// ═══════════════════════════════════════════════════════════════════════════
// PILOTAGE — le centre de pilotage sans PC (2026-09-28)
//
// POST. Deux familles d'appels :
//
// ① VEILLE — { action: "veille" }, lancée toutes les 5 min par pg_cron
//    (migration_pilotage_veille). Aucun compte : elle ne LIT que des agrégats
//    et n'ÉCRIT qu'une notification vers les appareils de l'éditeur, et
//    seulement sur un CHANGEMENT (decideAlerte). Plafonnée à 1/min, 20/h :
//    l'appeler en boucle ne fait rien de plus que la laisser tourner.
//    Elle porte AUSSI les rappels d'activité par push (_shared/rappels.js,
//    2026-10-05) : le minuteur serveur existait, aucune migration n'est
//    nécessaire. Idempotents (une marque par rappel) : la rappeler ne renvoie rien.
//
// ① bis MODÉRATION — { action: "moderation" }, lancée par son PROPRE minuteur
//    (migration_moderation_agent_2026-12-23, toutes les 2 min quand la file
//    n'est pas vide), sous le même secret que la veille. C'est le passage de
//    l'agent (_shared/moderation-agent.js) : il appelle un modèle, la veille
//    non — une panne ou une lenteur du modèle ne retarde jamais la veille.
//
// ② PILOTE — JWT de la personne, réservé au compte de l'éditeur (`autorise`,
//    échec fermé : 401 sans session, 403 pour tout autre compte).
//      etat · inscrits · connectes · ouvertures · relancer · fusionner · fermer · pause · reprendre · signalement · masquage · moderation_avis · moderation_lire · moderation_agent · reparer · reglages
//    Les gestes GitHub exigent le secret PILOTAGE_GITHUB_TOKEN (sinon 501, dit).
//    Plafond 30/min, 600/h.
//
// La clé service_role ne quitte jamais cette fonction. Aucun corps d'issue ni
// auteur n'en sort (resumerIssue) ; aucun texte d'erreur client n'est jamais
// transmis à un agent (une erreur se confie en relançant la Sentinelle, qui
// applique ses propres désamorçages).
// ═══════════════════════════════════════════════════════════════════════════
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.118.0";
import webpush from "npm:web-push@3.6.7";
import { abandonEnEchec, avecDelai, endpointPushSur, envoyerPushBorne, estApns, MAX_ABONNEMENTS_LUS } from "../_shared/push-sur.js";
import { verifierPlafondEnBase, reponsePlafond } from "../_shared/plafond.js";
import { REVISION } from "../_shared/revision.js";
import { aalDuJeton, egaliteConstante, fusionAutorisee, bornerFetch, lectureComplete } from "../_shared/pilotage.js";
// UNE file pour tout l'isolat : huit appels simultanés de l'écran partagent la même borne
// (voir bornerFetch). Seul le client `admin` y passe — c'est lui qui fait les rafales.
// PAS `userClient` : son unique `getUser` précède le contrôle d'accès et le plafond de débit,
// donc un flot d'appels sans jeton valide aurait rempli la file que partage la veille
// (contre-revue du 2026-12-12). Ni le canari (une requête, par le chemin public, exprès),
// ni GitHub, ni Netlify.
const fetchProjet = bornerFetch(fetch);
import {
  autorise, RELANCES, TITRE_PAUSE, STATUTS_SIGNALEMENT, estPauseDuPilote, estReparationDuPilote, reparationConfiee, issueSuivie,
  detailsErreurs, jauges, resumerIssue, verdict, decideAlerte, memoireAlerte, resumeEchelle,
  aReparer, titreReparation, corpsReparation, estReparation, REPARATIONS_MAX, COMMENTAIRE_CONFIER, dejaConfiee, compterAudience,
  activation, compteMesurable, dateUtc, GESTES_ACTIVATION, COHORTE_ACTIVATION_JOURS,
  PLAFONDS, bornesJours, estObjetAbsent, MAX_LIGNES_POSTGREST, COMPTE_PILOTE, estAveugle, mesureAveugle,
  tenirVerdict, verdictAffiche, tendance, fenetreMiseEnLigne, aFaire, compteCree, comptesRecents, COMPTES_RECENTS_MAX, NOM_MASQUE, nomDuCompte, demasquerProfils,
  pageInscrits, INSCRITS_PAR_PAGE, debutJourParis, connectesDuJour, nommerConnectes, CONNECTES_PAR_PAGE, ouverturesDuJour, resumerOuvertures, nommerOuvertures, resumerDetailOuverture, canariDu, ligneCanari, bandePassanteEstimee, coutMensuel, resumerPr, croissanceInscrits,
  EVT_GESTE, RELANCE_SUIVIE_MS, resumerRuns, tentativesARelire, runATranche, TENTATIVES_RELUES_MAX, EVENEMENTS_RUNS, partielGithub, RUNS_DU_VOYANT, ISSUES_PAR_FILTRE_MAX, LABELS_SUIVIS, shaValide, PILOTE_GITHUB, seuilsLancement,
  EVT_CANARI, CANARI_LECTURE_MS, CANARI_MARQUES_MAX, marqueCanari, bilanCanari, MIGRATION_TELEMETRIE_CLASSES, remplissage, remplissageAveugle, jaugeRemplissage,
} from "../_shared/pilotage.js";
import { croissance } from "../_shared/croissance.js";
import { envoyerRappels, MARQUE_UID } from "../_shared/rappels.js";
import { pousserConfirmations } from "../_shared/confirmations.js";
import {
  CLES_REGLAGES, COUPURES_AUTORISEES, normaliserReglage, normaliserMotif, decideDelestage, resumerReglages,
} from "../_shared/reglages.js";
import {
  RETOUR, REVEIL, CADENCE, EVT, enquetesEnCours, doitReveillerSentinelle, doitCadencerSentinelle, decideRetour, deploiementsProduction, choisirPrecedent,
  continuerPagination, TITRE_PROPOSITION, corpsProposition, modeRetour, reveilsEpuises, idGeste, commitCourt, prendreCreneau, rendreCreneau,
} from "../_shared/autonomie.js";
// Parcours critiques, politique d'automatisation, battement (2026-11-06).
import { bilanParcours, couverture as couvertureParcours, confirmerPannes, comptesAVerifier, melanger } from "../_shared/parcours.js";
import { POLITIQUE, autoriser, resumerPolitique } from "../_shared/politique-autonomie.js";
// L'agent de modération (2026-12-23) : son passage, et ce que l'écran en lit.
import { passage as passageModeration, lireEtat as lireEtatModeration, lectureEntiere as lectureEntiereModeration, RUNBOOK as RUNBOOK_MODERATION, SONNERIES as SONNERIES_MODERATION, PANNE_SONNE_APRES_MIN, TYPES as TYPES_MODERATION } from "../_shared/moderation-agent.js";
import { BATTEMENT, AUTEUR_BATTEMENT, BATTEMENT_TOUTES_MS, contenuBattement, resumerBattement } from "../_shared/battement.js";
import { EVT_ENVOI, TYPE_ACCUSE, ACTION_ACCUSE, DELAI_ACCUSE_MS, JUGEMENT_MAX_MS, FENETRE_RAPPELS_MS, FENETRE_APPELS_MS, UID_APPELS, NOTES_RAPPELS_MAX, NOTES_APPELS_MAX, FENETRE_NOTIFS_MS, UID_NOTIFS, NOTES_NOTIFS_MAX, PAQUET_RAPPELS, PLAFOND_PAQUET, adresseAccuse, pidNeuf, avecAccuse, bilanReception, serviceDe, pidsEnvoi, essaiDu } from "../_shared/reception.js";
import { APPELS_ACTIFS } from "../_shared/appels.js";
import { rendreLesPlaces } from "../_shared/stripe.js";

const corsHeaders = {
  "X-Passio-Revision": REVISION,
  "Access-Control-Expose-Headers": "X-Passio-Revision",
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const DEPOT = Deno.env.get("PILOTAGE_DEPOT") || "PASSIO74/passio-app";
const JETON_GH = Deno.env.get("PILOTAGE_GITHUB_TOKEN") || "";
const SITE = Deno.env.get("PILOTAGE_SITE") || "https://passio-app.netlify.app";
const EXTRA = Deno.env.get("PILOTAGE_EMAILS") || "";
// Retour arrière (_shared/autonomie.js, modeRetour) : sans jeton Netlify, rien ;
// avec, la veille PROPOSE et le pilote retire d'un toucher. Jamais de retrait
// automatique : le déclencheur est de la télémétrie écrite par des navigateurs,
// et un retrait automatique pourrait annuler un correctif de sécurité.
const JETON_NETLIFY = Deno.env.get("PILOTAGE_NETLIFY_TOKEN") || "";
const MODE_RETOUR = modeRetour(JETON_NETLIFY);
const SITE_NETLIFY = Deno.env.get("PILOTAGE_NETLIFY_SITE") || "eee53fe0-9fb2-41f4-ab70-0a4e2c3f01a1";
// Clé des marques de geste (idGeste) : un HMAC sous un secret que seule la
// fonction connaît. La clé service_role est posée sur toute fonction et ne
// sort jamais ; un HMAC ne la révèle pas.
const SECRET_GESTES = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
// L'adresse des accusés de réception (_shared/reception.js) : l'URL du projet et
// sa clé anon, PUBLIQUE. Absente ou mal formée → les notifications partent sans.
// L'adresse d'accusé (2026-11-07, adresseAccuse) : l'ancienne clé anon OU la
// publiable, l'URL lue ou déduite du projet. Mesuré : le premier essai est parti
// « sans_adresse » — la fonction ne recevait pas la clé sous la forme attendue.
const ADRESSE = adresseAccuse((n) => Deno.env.get(n));
const ACCUSE = ADRESSE.accuse;
type Admin = ReturnType<typeof createClient>;

// Les actions qui n'écrivent rien : interrompues, elles ne laissent aucun doute derrière elles.
const LECTURES_SEULES = new Set(["etat", "inscrits", "connectes", "ouvertures", "retour_apercu", "moderation_lire"]);

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  let corps: Record<string, unknown> = {};
  try { corps = await req.json(); } catch { /* corps vide = état */ }
  const action = String(corps.action || "etat");
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { global: { fetch: fetchProjet } });

  if (action === "veille") {
    // Secret obligatoire, partagé avec Vault/pg_cron et le workflow de secours.
    // Absent ou différent : aucun créneau, lecture ou geste de veille.
    const secret = Deno.env.get("PILOTAGE_VEILLE_SECRET") || "";
    const presente = req.headers.get("x-passio-veille") || "";
    const reconnu = !!secret && egaliteConstante(presente, secret);
    if (!reconnu) return json({ error: "Non authentifié" }, 401);
    return veille(admin);
  }
  if (action === "moderation") {
    // Même secret, même échec fermé que la veille : la clé anon seule ne lance aucun passage.
    const secret = Deno.env.get("PILOTAGE_VEILLE_SECRET") || "";
    const presente = req.headers.get("x-passio-veille") || "";
    if (!secret || !egaliteConstante(presente, secret)) return json({ error: "Non authentifié" }, 401);
    return moderation(admin);
  }

  const authHeader = req.headers.get("Authorization") ?? "";
  const userClient = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!,
    { global: { headers: { Authorization: authHeader } } });
  const { data: userData, error: userErr } = await userClient.auth.getUser();
  if (userErr || !userData?.user) return json({ error: "Non authentifié" }, 401);
  const user = userData.user;
  if (!autorise(user, EXTRA)) return json({ error: "Réservé au compte de l'éditeur." }, 403);
  // À poser (PILOTAGE_EXIGER_AAL2=1) APRÈS l'inscription d'un facteur TOTP, sinon le cockpit se ferme.
  if (Deno.env.get("PILOTAGE_EXIGER_AAL2") === "1" && aalDuJeton(authHeader) !== "aal2") return json({ error: "Second facteur requis." }, 403);

  const plafond = await verifierPlafondEnBase(admin, user.id, "pilotage", { parMinute: 30, parHeure: 600 });
  if (!plafond.ok) return reponsePlafond(plafond, corsHeaders);
  // Le pilote se marque : la veille le retrouve sans parcourir tous les comptes (uidsPilotes).
  await noterPilote(admin, user.id);

  const geste = async (): Promise<Response> => {
    switch (action) {
      // `frais` (2026-11-07) : relu juste après un geste, l'écran ne doit pas sortir du
      // cache de GitHub d'un AUTRE isolat, qui ne l'a pas vidé (lireGithub).
      case "etat": return json(await etat(admin, corps.frais === true));
      case "relancer": return relancer(admin, String(corps.cible || ""));
      case "essai": return essaiManuel(admin);
      case "fusionner": return fusionner(admin, Number(corps.numero), corps.sha);
      case "fermer": return fermer(Number(corps.numero));
      case "pause": return pause(true);
      case "reprendre": return pause(false);
      case "signalement": return traiterSignalement(admin, String(corps.id || ""), String(corps.statut || ""));
      case "masquage": return deciderMasquage(admin, String(corps.id || ""), String(corps.decision || ""), String(corps.type || "post"));
      case "moderation_avis": return avisModeration(admin, Number(corps.examen), String(corps.avis || ""));
      case "moderation_lire": return lireContenuModeration(admin, String(corps.type || ""), String(corps.id || ""));
      case "moderation_agent": return reglerModeration(admin, corps);
      case "reparer": return reparer(admin, corps);
      case "reglages": return poserReglage(admin, corps);
      case "retour_apercu": return retourApercu(admin);
      case "retour_arriere": return retourManuel(admin, corps);
      case "inscrits": return listerInscrits(admin, corps);
      case "connectes": return listerConnectes(admin, corps);
      case "ouvertures": return listerOuvertures(admin, corps);
      default: return json({ error: "Action inconnue." }, 400);
    }
  };
  // Une exception en plein geste (GitHub muet, délai dépassé) n'est ni un succès ni un refus
  // (2026-11-12, contre-revue) : elle sortait en 500 nu, et l'écran n'en disait rien d'utile. Un
  // geste qui ÉCRIT est peut-être parti — c'est dit ; rien n'est promis, rien n'est rejoué.
  try { return await geste(); }
  catch (err) {
    // Un DÉFAUT DU CODE (une variable jamais déclarée — le défaut de #753) n'est pas une panne de GitHub : il se dit
    // comme tel, en erreur dans les journaux (seconde relecture de #848). Seule la ReferenceError le prouve : une
    // SyntaxError vient aussi d'un CORPS qui n'est pas du JSON (`Response.json()` sur une page HTML de GitHub, un corps
    // Netlify vide), une RangeError d'une date illisible, une TypeError d'un `fetch` qui ne joint pas GitHub — des
    // DONNÉES ou le réseau, donc ambiguës : « peut-être parti » (relecture de #866).
    // Par le NOM, pas `instanceof` : une erreur venue d'un autre domaine d'exécution garde son nom.
    const defaut = String((err as { name?: string })?.name || "") === "ReferenceError";
    const trace = JSON.stringify({ action: action.slice(0, 30), nom: String((err as { name?: string })?.name || ""), erreur: String((err as { message?: string })?.message || err).slice(0, 120) });
    if (defaut) {
      console.error("pilotage : défaut du code dans un geste " + trace);
      return json({ error: "Erreur interne du pilotage (un défaut du code, pas une panne de GitHub) : le geste a peut-être été fait en partie. Relis l'écran ; le défaut est dans les journaux de la fonction." }, 500);
    }
    console.warn("pilotage : geste interrompu " + trace);
    return json({ error: LECTURES_SEULES.has(action) ? "La lecture n'a pas abouti : réessaie dans un instant."
      : "Le geste a été interrompu (GitHub ou la base n'a pas répondu) : il est peut-être parti. Relis l'écran avant de retoucher." }, 502);
  }
});

// ─── ① Veille ───────────────────────────────────────────────────────────────
// Réservée aux ordonnanceurs qui présentent le secret de veille.
// La clé anon seule ne donne aucun accès.
// Le créneau est ATOMIQUE (`prendreCreneau`, clé primaire sous HMAC) : l'ancien plafond
// « lire, puis écrire » laissait passer DEUX veilles en parallèle une fois sur
// deux depuis que deux ordonnanceurs l'appellent à la même seconde (2026-10-21)
// — rappel envoyé deux fois, voyant noté deux fois (mesuré le 2026-11-06).
async function veille(admin: Admin) {
  const creneau = await prendreCreneau(admin, "systeme:pilotage-veille", "pilotage-veille", SECRET_GESTES);
  if (!creneau.ok) {
    // Pris : une autre veille tourne ou vient de tourner — rien à dire. Erreur :
    // la veille ne tourne pas, et sans cette trace seul le battement périmé
    // (35 min) le dirait, sans sa cause. La réponse publique, elle, ne change pas.
    if (creneau.raison === "erreur") console.warn("veille : créneau refusé " + JSON.stringify({ code: (creneau as { code?: string }).code || "?" }));
    return json({ ok: true, ignore: "trop tôt" });
  }
  // Les signaux (pilotage_audience, 5 min) sont lus AVEC le reste : l'alerte
  // en a besoin (veille aveugle) et ne les attend pas plus que les autres.
  const t0 = Date.now();
  const [sante, signalements, github, dispo, dues, rapBrut, rempl, can, aud, parc] = await Promise.allSettled([lireSante(admin), lireSignalements(admin), lireGithub(), sonder(), lirePlacesDues(admin), avecDelai(rappels(admin), 20_000, { abandon: "delai" }), lireRemplissage(admin), lireCanari(admin), audience(admin, 300), lireParcoursVeille(admin)]);
  const val = <T>(r: PromiseSettledResult<T>) => (r.status === "fulfilled" ? r.value : null);
  // Un tour coupé par la borne de 20 s est un ÉCHEC (sujet 156) : la sentinelle
  // d'`avecDelai` résout, elle ne rejette pas — sans cela, ni `rappels_echec` ni
  // battement « ko » (_shared/push-sur.js, `abandonEnEchec`).
  const rap = abandonEnEchec(rapBrut);
  // Un rappel en panne ne doit ni casser la veille ni passer inaperçu : il
  // laisse une trace mesurable (analytics_events, user_id système).
  if (rap.status === "rejected") {
    const m = String((rap.reason && (rap.reason as { message?: string }).message) || rap.reason).slice(0, 200);
    try { await admin.from("analytics_events").insert({ user_id: MARQUE_UID, event: "rappels_echec", properties: { message: m } }); } catch { /* */ }
  }
  const signaux: Audience | null = val(aud);
  // Les parcours critiques (2026-11-06) entrent dans le voyant : un parcours
  // CRITIQUE en panne (comptes serveur distincts, _shared/parcours.js) sonne.
  const parcoursVeille = val(parc);
  // La table de télémétrie (2026-11-21, T2) : son remplissage et la mémoire du canari entrent dans le voyant —
  // pleine, elle refuse les signaux de panne eux-mêmes, et tout ce qui est compté ci-dessus se tait.
  const e = { sante: val(sante), signalements: val(signalements), github: val(github), aveugle: signaux && signaux.exact ? mesureAveugle(signaux) : null, parcours: parcoursVeille, placesDues: val(dues),
    remplissage: val(rempl), canari: val(can) };
  // L'ALERTE D'ABORD : rien de ce qui suit (Netlify, GitHub, base) ne doit
  // pouvoir la retarder ni la faire taire.
  const v = verdict(e);
  // La MÉMOIRE du voyant (2026-11-12) : illisible n'est pas « aucun état ». Sa lecture en échec
  // rendait null, et la veille notait alors le voyant du moment comme un premier état : un vert
  // posé ainsi effaçait un rouge sans jamais dire « résolu » (pilotage-chemins ㉛).
  const memoire = await lireEtatMemorise(admin);
  const prec = memoire.etat;
  // Une source illisible n'est pas une source calme (2026-10-23, tenirVerdict) :
  // une lecture incomplète ne fait jamais BAISSER le voyant mémorisé — sinon
  // une lecture GitHub manquée sonne « Problème résolu », et la suivante
  // « Problème » de nouveau.
  // Une lecture des parcours TRONQUÉE (au-delà de 5 pages) ne prouve pas le calme :
  // un flot de lignes peut pousser l'heure réelle hors de la lecture (revue adversariale).
  // Des EXÉCUTIONS non lues non plus (2026-11-12, partielGithub) — celles que le VOYANT lit
  // (RUNS_DU_VOYANT) : on ne sait pas si la dernière mise en ligne a réussi. Le scan de sécurité,
  // que `verdict` ne lit pas, ne tient rien : illisible, il figeait la veille (relecture de #866).
  // Les issues, elles, ne tiennent JAMAIS le voyant : le dépôt est public, et tenir tant qu'il y a
  // du bruit donnait à un tiers le moyen de figer la veille — plus de « résolu », et un nouveau
  // rouge ne sonnait plus (contre-revue du 12/11).
  const runsNonLusVoyant = (((e.github as { runsNonLus?: string[] } | null)?.runsNonLus) || []).filter((c) => (RUNS_DU_VOYANT as readonly string[]).includes(c));
  const partielGh = partielGithub({ runsNonLus: runsNonLusVoyant }) as string[];
  // Le remplissage et la mémoire du canari non plus (2026-11-21) : illisibles, un rouge « table pleine »
  // se lirait « résolu » à la première lecture manquée.
  const incomplet = [sante, signalements, github, parc, rempl, can].some((r) => r.status === "rejected") || !!(parcoursVeille && parcoursVeille.tronque) || partielGh.length > 0;
  // Une lecture incomplète laisse sa raison dans les journaux de la fonction : sans elle, rien ne disait
  // pourquoi le voyant mémorisé restait figé. Des codes et des délais, jamais une donnée.
  if (incomplet) {
    const raison = (r: PromiseSettledResult<unknown>) => (r.status === "rejected" ? String((r.reason && (r.reason as { message?: string }).message) || r.reason).slice(0, 120) : "ok");
    console.warn("veille : lecture incomplète " + JSON.stringify({ sante: raison(sante), signalements: raison(signalements), github: partielGh.length ? ("en partie : " + partielGh.join(" ; ")).slice(0, 160) : raison(github), parcours: raison(parc), remplissage: raison(rempl), canari: raison(can) }));
  }
  if (memoire.illisible) console.warn("veille : état mémorisé illisible " + JSON.stringify({ code: memoire.code || "?" }));
  const vt = tenirVerdict(prec, v, incomplet);
  // Les codes des raisons rouges (2026-11-21, T3) viennent du verdict MESURÉ (`v`), jamais du voyant tenu :
  // une raison neuve venue d'une source lue sonne même pendant une lecture incomplète.
  const mesuree = { codes: v.couleur === "rouge" ? v.codes : [], rouges: v.couleur === "rouge" ? v.rouges : [] };
  const actuel = { couleur: vt.couleur, raisons: vt.raisons, dispo: val(dispo) !== false, ...mesuree, tenu: !!vt.tenu };
  const d = decideAlerte(prec, actuel);
  // La mémoire des raisons APRÈS la décision, et gardée : elle ne doit jamais empêcher de sonner.
  let memo: { codes: string[]; annonces: Record<string, string> };
  try { memo = memoireAlerte(prec, actuel, d); }
  catch { memo = { codes: (Array.isArray(actuel.codes) ? actuel.codes : []).filter((c: unknown) => typeof c === "string").slice(0, 24), annonces: {} }; }
  // L'ensemble des raisons rouges a changé sous un rouge qui dure : l'état se réécrit (sinon une raison
  // réparée puis revenue ne re-sonnerait pas). Un état d'avant ce lot, sans `codes`, n'est pas réécrit pour ça.
  const codesPrec = prec && Array.isArray(prec.codes) ? prec.codes : null;
  const codesChange = !!codesPrec && actuel.couleur === "rouge" && (codesPrec.length !== memo.codes.length || memo.codes.some((c) => !codesPrec.includes(c)));
  // Mémoire illisible : seul ce qui SONNE (un rouge, un site injoignable) s'écrit — l'alerte
  // d'abord, quitte à sonner deux fois. Tout autre voyant attend la lecture suivante.
  const change = memoire.illisible ? d.sonner : (!prec || prec.couleur !== actuel.couleur || prec.dispo !== actuel.dispo || d.sonner || codesChange);
  const seulCodes = !!prec && prec.couleur === actuel.couleur && prec.dispo === actuel.dispo && !d.sonner && codesChange;
  // UNE transition par état mémorisé : son identifiant est un HMAC de l'état
  // qu'elle remplace (`prec.le`). Deux veilles qui se chevauchent (le créneau
  // espace les DÉPARTS, pas les durées : une veille de plus d'une minute, puis
  // un appel suivant) lisent le même état ; la seconde se heurte à la clé
  // primaire et ne sonne pas une seconde fois (revue adversariale du
  // 2026-11-06). Toute AUTRE erreur d'écriture laisse sonner : l'alerte d'abord.
  // Sans état LU, pas de clé déterministe : `lireEtatMemorise` rend null aussi
  // quand sa lecture échoue, et une clé fixe (« initial ») aurait fait passer la
  // deuxième lecture en échec pour un doublon — une vraie alerte tue. Sans état,
  // un doublon reste possible, un silence jamais.
  let dejaNotee = false;
  if (change) {
    const id = prec && prec.le ? await idGeste(`pilotage_etat:${prec.le}`, SECRET_GESTES).catch(() => null) : null;
    const { error: ee } = await admin.from("analytics_events").insert({ ...(id ? { id } : {}), user_id: "systeme:pilotage", event: "pilotage_etat", properties: {
      couleur: actuel.couleur, dispo: actuel.dispo, raisons: (actuel.raisons || []).slice(0, 4),
      alerteLe: d.sonner ? new Date().toISOString() : (prec && prec.alerteLe) || null,
      dispoDepuis: !prec || prec.dispo !== actuel.dispo ? new Date().toISOString() : prec.dispoDepuis || null,
      codes: memo.codes, annonces: memo.annonces,
      // Réécrite pour ses seuls codes (même couleur, même dispo, rien n'a sonné) : marquée, et l'historique
      // de l'écran l'écarte — un code qui clignote aurait rempli les lignes lues (contre-revue de B1).
      ...(seulCodes ? { motif: "codes" } : {}),
    } });
    dejaNotee = !!ee && String((ee as { code?: string }).code || "") === "23505";
  }
  let envoyes = 0;
  if (d.sonner && !dejaNotee) envoyes = await sonnerPilote(admin, d.titre!, d.texte || "");
  // Puis ce qui agit seul (délestage 2026-10-11 ; réveil et proposition
  // 2026-10-12, _shared/autonomie.js). Chaque étape est isolée : une panne de
  // l'une ne casse ni les autres ni la veille. Les signaux ont été lus UNE fois,
  // plus haut (pilotage_audience, fenêtre de 5 min) ; absents (migration pas
  // encore appliquée), rien ne bouge.
  const etape = async (f: () => Promise<Record<string, unknown>>) => {
    try { return await f(); } catch (err) { return { erreur: String((err as { message?: string })?.message || err).slice(0, 120) }; }
  };
  // Chaque geste passe d'abord par la politique (_shared/politique-autonomie.js) :
  // invalide, en observation ou en pause → aucun geste, l'observation continue.
  const delestage = await etape(() => delestageAuto(admin, signaux, e.remplissage));
  const reveil = await etape(() => reveillerSentinelle(admin, e.github as GhEtat | null, signaux, parcoursVeille));
  // La cadence APRÈS le réveil (2026-11-21) : un passage que le réveil vient de lancer suffit.
  const cadence = await etape(() => cadencerSentinelle(admin, e.github as GhEtat | null, reveil));
  const retour = await etape(() => proposerRetour(admin));
  const canari = await etape(() => emettreCanari());
  // La MÉMOIRE du canari (2026-11-21, T2) : un refus laisse une marque, le succès qui clôt une suite aussi.
  // APRÈS l'alerte (rien ne la retarde) et après l'émission : le voyant de CE passage a jugé les marques
  // d'avant, celui du passage suivant jugera celle-ci. Sa propre panne ne casse rien (étape isolée).
  await etape(() => noterCanari(admin, canari, e.canari));
  // L'essai des alertes (2026-11-07) : sans note d'envoi depuis 7 jours, rien ne
  // prouve que le téléphone sonnerait ; un essai part, de jour, et s'accuse.
  const essai = await etape(() => essayerAlertes(admin));
  // L'argent des activités qui n'auront pas lieu (2026-12-23) : rendu ici, que le téléphone de l'organisateur
  // ait fini ou non, que son compte existe encore ou non.
  const remboursements = await etape(() => rembourserPlaces(admin));
  // Le battement EN DERNIER : il prouve que la veille est allée au bout, et dit
  // ce qu'elle a lu et décidé (_shared/battement.js). Son échec ne casse rien.
  const pol = resumerPolitique();
  const battement = await etape(() => battre(admin, contenuBattement({
    // GitHub lu en partie et mémoire illisible sont des lectures manquées : le battement les dit « ko ».
    lectures: { sante, signalements, github: partielGh.length ? { status: "rejected" } : github, parcours: parc, disponibilite: dispo, rappels: rap, audience: aud,
      memoire: { status: memoire.illisible ? "rejected" : "fulfilled" }, remplissage: rempl, canari: can },
    verdict: vt, sonne: d.sonner, gestes: { delestage, reveil, cadence, retour, canari, essai, remboursements }, politique: pol, parcours: parcoursVeille,
    // La mesure d'échelle (2026-11-21, T3) : des NOMBRES, de quoi calibrer les taux (TAUX_VOYANT_PM).
    echelle: { ...(e.sante || {}), connectes5: connectes5(signaux) },
    revision: REVISION, dureeMs: Date.now() - t0,
  })));
  // Les compteurs des rappels ne sortent PAS dans cette réponse : la veille est
  // appelable avec la seule clé anon (publique), et combien d'activités ont lieu
  // dans les 24 h ou combien de comptes sont abonnés ne regardent personne. Ils
  // se lisent dans `analytics_events` (marques `rappel_activite`, `rappels_echec`).
  // ⚠️ RÉPONSE PUBLIQUE MINIMALE (revue adversariale du 2026-11-06) : la veille
  // s'appelle avec la clé anon. Le voyant et les décisions renvoyés servaient
  // d'ORACLE pour régler une dilution des parcours. Tout se lit au pilotage, au
  // battement (analytics_events) et dans les journaux de la fonction.
  console.log("veille " + JSON.stringify({ couleur: actuel.couleur, sonne: d.sonner, envoyes, reveil: !!(reveil && reveil.lance), cadence: !!(cadence && cadence.lance), battement: !!(battement && battement.ecrit) }));
  return json({ ok: true });
}

// Canari serveur (2026-10-31, VEILLE #627) : la veille ne s'éteint pas, le
// poste si. Clé ANON, comme un client public : un refus RLS ou de débit se lit
// dans `{ error }` (le SDK ne lève pas) et la veille le rapporte sans tomber.
async function emettreCanari(): Promise<Record<string, unknown>> {
  if (!canariDu(new Date().getUTCMinutes())) return { emis: false };
  const anon = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error } = await anon.from("telemetry_events").insert(ligneCanari("can_srv_" + crypto.randomUUID()));
  // Le CODE part avec le motif (PT429 : borne ou débit ; 42501 : RLS ; 57014 : délai) : `noterCanari` les range.
  if (error) return { emis: false, erreur: String(error.message || error).slice(0, 120), code: String((error as { code?: string }).code || "").slice(0, 10) };
  return { emis: true };
}

// ─── La table de télémétrie se ferme, et personne ne le voit (2026-11-21, T2) ─
// Logique et textes : _shared/pilotage.js (bilanCanari, remplissage). Ici, les lectures et l'écriture.
// La MÉMOIRE du canari : les marques `pilotage_canari` des deux dernières heures, sous l'auteur système
// (écrites par la clé de service : un navigateur ne les forge pas, RLS analytics_insert_own). Une
// lecture en échec LÈVE : « non lu », jamais « aucun refus ».
async function lireCanari(admin: Admin) {
  const { data, error } = await admin.from("analytics_events").select("created_at,properties").eq("event", EVT_CANARI).eq("user_id", "systeme:pilotage")
    .gte("created_at", ilYa(CANARI_LECTURE_MS)).order("created_at", { ascending: false }).limit(CANARI_MARQUES_MAX);
  if (error) throw error;
  return bilanCanari(data || []);
}
// La marque de CE passage (marqueCanari) : chaque refus, et le succès qui clôt une suite — rien en temps
// normal. Aux journaux, le CODE d'un refus d'écriture, jamais le motif (un texte du serveur).
async function noterCanari(admin: Admin, resultat: Record<string, unknown>, bilan: { enCours?: boolean } | null) {
  const m = marqueCanari(resultat, bilan);
  if (!m) return { note: false };
  const { error } = await admin.from("analytics_events").insert({ user_id: "systeme:pilotage", event: EVT_CANARI, properties: m });
  if (error) { console.warn("veille : marque du canari refusée " + JSON.stringify({ code: String((error as { code?: string }).code || "?") })); return { note: false }; }
  return { note: true };
}
// Le REMPLISSAGE de `telemetry_events`. Après la migration des classes : `telemetrie_remplissage()`, en temps
// constant (statistiques du serveur, seuils relus des deux déclencheurs). AVANT (fonction absente, PGRST202) :
// UN compte exact sous la clé de service — « un compte du pilotage se compte en base » —, borné à 4 s ; au-delà,
// « non mesuré » (null), JAMAIS 0. Mesuré le 21/11 : 6 ms pour 14 000 lignes, linéaire (≈ 0,35 s à 800 000).
// Une erreur de la fonction qui n'est PAS une absence (délai, panne) LÈVE, et un remplissage NON MESURÉ aussi
// (compte abandonné, réponse sans nombre) : une lecture non lue n'est pas une table vide — l'écran ne passe pas
// au vert, la veille tient son voyant (sinon un rouge « télémétrie pleine » sonnait « résolu » sur un compte lent).
// ⚠️ « Absente » = PGRST202 SEUL (PostgREST ne trouve pas la fonction), pas `estObjetAbsent` (contre-revue du 21/11) : un
// 42883 levé DEPUIS la fonction (un objet qu'elle appelle a disparu) ouvrait le repli, et une table qui stationne à 91 %
// — orange, le régime normal après migration — était jugée sur les seuils d'AVANT : rouge, sonnerie, et une ligne qui
// demandait d'appliquer une migration déjà en base. Reste PGRST202 quand PostgREST perd son cache de schéma : fiche, limite 18.
const REMPLISSAGE_DELAI_MS = 4000;
const fonctionSqlAbsente = (e: unknown) => String((e as { code?: string } | null)?.code || "") === "PGRST202";
async function lireRemplissage(admin: Admin) {
  const { data, error } = await admin.rpc("telemetrie_remplissage");
  let r: ReturnType<typeof remplissage>;
  if (!error && data && typeof data === "object") r = remplissage(data as Record<string, unknown>);
  else {
    if (error && !fonctionSqlAbsente(error)) throw error;
    const n = await avecDelai(compter(admin.from("telemetry_events").select("id", { count: "exact", head: true })), REMPLISSAGE_DELAI_MS, null);
    r = remplissage({ vivantes: n }, { migration: MIGRATION_TELEMETRIE_CLASSES });
  }
  if (r.vivantes === null) throw new Error("remplissage de la télémétrie non mesuré (compte abandonné après " + REMPLISSAGE_DELAI_MS / 1000 + " s, ou réponse sans nombre)");
  return r;
}

// L'argent dû qui n'arrive pas : Stripe refuse depuis plus d'une heure (la veille essaie toutes les 5 minutes), ou le
// remboursement accepté a échoué ensuite, et l'organisation n'a pas dit l'avoir rendu autrement en trois jours (un
// mois après, c'est entre eux). Bornée : « combien », pas « lesquelles ». Sans la migration : rien n'est dû.
const DUES_LUES_MAX = 50;
async function lirePlacesDues(admin: Admin): Promise<number> {
  const places = () => admin.from("event_paiements").select("id");
  const [dues, rejetees] = await Promise.all([
    places().eq("statut", "paye").lt("a_rendre_le", ilYa(3600e3)).limit(DUES_LUES_MAX),
    places().eq("remboursement", "echoue").lt("remboursement_le", ilYa(3 * 864e5)).gt("remboursement_le", ilYa(30 * 864e5)).limit(DUES_LUES_MAX),
  ]);
  const error = dues.error || rejetees.error;
  if (error) { if (colonneAbsente(error)) return 0; throw error; }
  return dues.data.length + rejetees.data.length;
}
const colonneAbsente = (e: unknown) => ["42703", "42P01", "PGRST204", "PGRST205"].includes(String((e as { code?: string } | null)?.code || ""));
/** Rembourse ce que la base dit devoir (_shared/stripe.js). Sans clé Stripe : rien. */
async function rembourserPlaces(admin: Admin): Promise<Record<string, unknown>> {
  const pol = autoriser(POLITIQUE, "rembourser_places");
  if (!pol.ok) return { inactif: true, raison: "politique:" + pol.raison };
  const cle = Deno.env.get("STRIPE_SECRET_KEY") || "";
  if (!cle) return { inactif: true };
  let r: { dues: number; rendues: number; refusees: number };
  try { r = await rendreLesPlaces(admin, cle, { max: POLITIQUE.runbooks.rembourser_places.limites.parTour }); }
  catch (err) { if (colonneAbsente(err)) return { raison: "migration absente" }; throw err; }
  // Des nombres, jamais une personne ni un paiement : les refus de Stripe, eux, se lisent sous « stripe_refus ».
  if (r.dues) console.log("places à rendre " + JSON.stringify(r));
  return { ...r, ecrit: r.rendues > 0, raison: r.refusees ? "refuses:" + r.refusees : "rien" };
}

/** Rappels d'activité (J-3, J-1, H-2) sur les appareils des participants, appli fermée comprise. */
async function rappels(admin: Admin) {
  // Un geste de la veille comme les autres : il pousse ET oublie les abonnements
  // morts — sous la politique (revue adversariale du 2026-11-06).
  const pol = autoriser(POLITIQUE, "rappels_activite");
  if (!pol.ok) return { inactif: "politique:" + pol.raison };
  const pub = Deno.env.get("VAPID_PUBLIC_KEY"), priv = Deno.env.get("VAPID_PRIVATE_KEY");
  if (!pub || !priv) return { inactif: "VAPID absent" };
  webpush.setVapidDetails(Deno.env.get("VAPID_SUBJECT") || "mailto:passioadmin@gmail.com", pub, priv);
  if (Deno.env.get("PASSIO_CONFIRMATIONS_PUSH") === "1") {
    // Borné à part (sujet 156) : un rattrapage qui traîne ne consomme plus les 20 s des rappels.
    await avecDelai(pousserConfirmations(admin, webpush.sendNotification.bind(webpush), ACCUSE)
      .catch(() => console.warn("confirmations : rattrapage indisponible")), 8_000, null);
  }
  // deno-lint-ignore no-explicit-any
  return envoyerRappels(admin, (sub: any, charge: string, opts: any) => webpush.sendNotification(sub, charge, opts), Date.now(), SECRET_GESTES, ACCUSE);
}

/**
 * L'essai des alertes (_shared/reception.js, `essaiDu`) : un geste du catalogue
 * (`essai_alertes`), borné à une fois par 7 jours sans AUCUNE note d'envoi du
 * pilote, de jour à Paris. La note qu'il laisse (essai: true) le rend jugeable
 * comme une alerte : « reçu sur N appareils », ou sa ligne « À faire ».
 */
async function essayerAlertes(admin: Admin) {
  const pol = autoriser(POLITIQUE, "essai_alertes");
  if (!pol.ok) return { inactif: "politique:" + pol.raison };
  const { data, error } = await admin.from("analytics_events").select("created_at,properties")
    .eq("event", EVT_ENVOI).eq("user_id", "systeme:pilotage").order("created_at", { ascending: false }).limit(1);
  if (error) throw error;
  if (!essaiDu({ derniereNote: (data || [])[0] || null, maintenant: Date.now(), revision: REVISION })) return { essai: "pas_du" };
  const n = await sonnerPilote(admin, "Essai de tes alertes", "Rien à faire : sans alerte depuis 7 jours, PASSIO vérifie que ses alertes t'arrivent bien.", { essai: true });
  return { essai: "envoye", appareils: n };
}

// Un essai À LA DEMANDE (2026-11-07) : le « Régler » de la ligne des alertes. Il
// PROUVE, ou non, que le téléphone reçoit — au lieu d'ouvrir une page qui ne
// changeait rien à la ligne. Borné : un envoi au pilote toutes les 2 min au plus,
// essai ou alerte ; une lecture en échec n'envoie rien. 10 min d'abord : mesuré le
// 07/11, quatre touchers refusés en cinq minutes, juste après avoir mis à jour
// l'appareil qui devait accuser — le pilote est le seul destinataire.
const ESSAI_MANUEL_MIN_MS = 2 * 60e3;
async function essaiManuel(admin: Admin) {
  const { data, error } = await admin.from("analytics_events").select("created_at")
    .eq("event", EVT_ENVOI).eq("user_id", "systeme:pilotage").order("created_at", { ascending: false }).limit(1);
  if (error) return json({ error: "Lecture impossible : aucun essai n'est parti." }, 503);
  const dernier = dateUtc(data && data[0] ? data[0].created_at : null);
  if (Number.isFinite(dernier) && Date.now() - dernier < ESSAI_MANUEL_MIN_MS) {
    const reste = Math.max(1, Math.ceil((ESSAI_MANUEL_MIN_MS - (Date.now() - dernier)) / 1000));
    return json({ error: "Un envoi vient de partir : le suivant est possible dans " + reste + " s." }, 409);
  }
  const n = await sonnerPilote(admin, "Essai de tes alertes", "Tu l'as demandé depuis le pilotage : si tu lis ceci, tes alertes t'arrivent.", { essai: true, manuel: true });
  if (!n) return json({ error: "Aucun appareil n'a accepté l'essai : ouvre PASSIO avec le compte éditeur et autorise les notifications." }, 409);
  return json({ ok: true, message: "Essai envoyé à " + n + " appareil(s)" + (ACCUSE ? " : son accusé s'affiche dans Réglages › Alertes dans la minute." : ", sans adresse d'accusé : sa réception ne peut pas être mesurée.") });
}

/**
 * Les accusés de réception (_shared/reception.js). Revue adversariale du
 * 2026-11-06 : un compte qui reçoit SON rappel connaît SON pid et peut en
 * déposer des milliers d'accusés anonymes. Donc :
 *   ① la DERNIÈRE alerte se lit seule (sa note), et ses accusés par SES pid —
 *      inconnus de tout autre que les appareils du pilote : aucun flot ne la noie ;
 *   ② les rappels des 24 h se lisent par paquets de PAQUET_RAPPELS pid ; un
 *      paquet plein, ou une liste de notes au plafond, rend le taux « partiel » ;
 *   ③ les appels mesurés (2026-11-07, un sur dix) de même, à part : un appelé
 *      qui noie SON pid ne rend « partiel » que le taux des appels ;
 *   ④ les notifications sociales mesurées (même jour, une sur vingt) de même, à
 *      part — mais leurs notes au-delà de NOTES_NOTIFS_MAX ne rendent PAS le taux
 *      « partiel » : la lecture prend les plus récentes et le bilan dit depuis
 *      quand (`notifsLimitees`) ; seul un paquet d'accusés plein le fait.
 * L'index (type, received_at) de telemetry_events borne chaque lecture aux
 * lignes `push` (un index sur le pid serait une migration : § 8).
 */
async function lireReception(admin: Admin) {
  type Note = { created_at: string; properties: Record<string, unknown> };
  type Accuse = { pid: string; received_at: string };
  const maintenant = Date.now();
  const depuis = new Date(maintenant - JUGEMENT_MAX_MS).toISOString();
  const lirePush = (pids: string[], apres: string, plafond: number) => admin.from("telemetry_events").select("pid:meta->>pid,received_at")
    .eq("type", TYPE_ACCUSE).eq("action", ACTION_ACCUSE).gte("received_at", apres).in("meta->>pid", pids).limit(plafond);
  // Les notes d'un genre sur sa fenêtre, les plus récentes d'abord : `plafond`, et
  // UNE de plus — 300 notes lues ne disent pas s'il y en avait 301 (revue du 2026-11-07).
  const lireNotes = (auteur: string, fenetreMs: number, plafond: number) => admin.from("analytics_events").select("created_at,properties")
    .eq("event", EVT_ENVOI).eq("user_id", auteur).gte("created_at", new Date(maintenant - fenetreMs).toISOString())
    .order("created_at", { ascending: false }).limit(plafond + 1);
  // Les accusés d'une liste de pid, par paquets de PAQUET_RAPPELS : un paquet
  // plein (un pid noyé de faux accusés) rend la mesure « partielle », jamais fausse.
  const parPaquets = async (pids: string[]) => {
    let lus: Accuse[] = [];
    let plein = false;
    for (let i = 0; i < pids.length; i += PAQUET_RAPPELS) {
      const { data, error } = await lirePush(pids.slice(i, i + PAQUET_RAPPELS), depuis, PLAFOND_PAQUET);
      if (error) throw error;
      if ((data || []).length >= PLAFOND_PAQUET) plein = true;
      lus = lus.concat((data || []) as Accuse[]);
    }
    return { lus, plein };
  };
  const pidsDes = (notes: Note[]) => [...new Set(notes.flatMap((e) => pidsEnvoi(e)))];
  const { data: alertes, error: e1 } = await admin.from("analytics_events").select("created_at,properties")
    .eq("event", EVT_ENVOI).eq("user_id", "systeme:pilotage").gte("created_at", depuis)
    .order("created_at", { ascending: false }).limit(1);
  if (e1) throw e1;
  const { data: rappels, error: e2 } = await lireNotes(MARQUE_UID, FENETRE_RAPPELS_MS, NOTES_RAPPELS_MAX);
  if (e2) throw e2;
  // Les appels (notify-call, 2026-11-07, _shared/appels.js) : un sur dix porte un
  // accusé ; ses notes sous `systeme:appels`, que seule la fonction écrit.
  const { data: appels, error: e3 } = await lireNotes(UID_APPELS, FENETRE_APPELS_MS, NOTES_APPELS_MAX);
  if (e3) throw e3;
  // Les notifications sociales (même jour) : une sur vingt porte un accusé ; ses
  // notes sous `systeme:notifs`, que seule notify-call écrit.
  const { data: notifs, error: e4 } = await lireNotes(UID_NOTIFS, FENETRE_NOTIFS_MS, NOTES_NOTIFS_MAX);
  if (e4) throw e4;
  const notesRappels = ((rappels || []) as Note[]).slice(0, NOTES_RAPPELS_MAX);
  const notesAppels = ((appels || []) as Note[]).slice(0, NOTES_APPELS_MAX);
  const notesNotifs = ((notifs || []) as Note[]).slice(0, NOTES_NOTIFS_MAX);
  const envois = [...(alertes || []), ...notesRappels, ...notesAppels, ...notesNotifs] as Note[];
  let accuses: Accuse[] = [];
  const derniere = (alertes || [])[0] as Note | undefined;
  if (derniere) {
    const pids = pidsEnvoi(derniere);
    if (pids.length) {
      // La note est écrite APRÈS tous les envois : un appareil rapide accuse avant
      // elle. La borne basse recule donc du délai d'accusé — ces pid ne sont connus
      // que des appareils du pilote, aucun flot ne s'y glisse (revue du 2026-11-07).
      const le = Date.parse(derniere.created_at);
      const apres = Number.isFinite(le) ? new Date(le - DELAI_ACCUSE_MS).toISOString() : depuis;
      const { data, error } = await lirePush(pids, apres, 200);
      if (error) throw error;
      accuses = accuses.concat((data || []) as Accuse[]);
    }
  }
  const [r, a, n] = await Promise.all([parPaquets(pidsDes(notesRappels)), parPaquets(pidsDes(notesAppels)), parPaquets(pidsDes(notesNotifs))]);
  accuses = accuses.concat(r.lus, a.lus, n.lus);
  // Plus de notes que le plafond, ou un paquet plein : « partiel », genre par genre.
  const tronqueRappels = (rappels || []).length > NOTES_RAPPELS_MAX || r.plein;
  const tronqueAppels = (appels || []).length > NOTES_APPELS_MAX || a.plein;
  // Les notifications sociales : seul un paquet plein rend « partiel » ; plus de
  // notes que la lecture n'en prend raccourcit la fenêtre, et le bilan le dit.
  const tronqueNotifs = n.plein;
  const notifsLimitees = (notifs || []).length > NOTES_NOTIFS_MAX;
  // `appelsActifs` : appels coupés (pilote), l'écran le dit au lieu de « 0 appel mesuré ».
  return bilanReception({ envois, accuses, maintenant, tronqueRappels, tronqueAppels, appelsActifs: APPELS_ACTIFS, tronqueNotifs, notifsLimitees });
}

// Le dernier voyant noté par la veille. `illisible` (2026-11-12) : la lecture a échoué — ce
// n'est PAS « aucun état », et l'appelant ne doit ni noter un premier état ni conclure à un retour.
type EtatMemorise = { couleur?: string; dispo?: boolean; raisons?: string[]; alerteLe?: string | null; dispoDepuis?: string | null; codes?: unknown; annonces?: unknown; le: string };
async function lireEtatMemorise(admin: Admin): Promise<{ etat: EtatMemorise | null; illisible: boolean; code?: string }> {
  try {
    const { data, error } = await admin.from("analytics_events").select("properties,created_at").eq("event", "pilotage_etat")
      .eq("user_id", "systeme:pilotage").order("created_at", { ascending: false }).limit(1);
    if (error) return { etat: null, illisible: true, code: String((error as { code?: string }).code || "lecture") };
    const r = data && data[0];
    return { etat: r ? { ...(r.properties || {}), le: r.created_at } as EtatMemorise : null, illisible: false };
  } catch (_e) { return { etat: null, illisible: true, code: "injoignable" }; }
}

/** La page répond-elle ? Deux essais de 8 s sur release.json (léger, jamais en cache). */
async function sonder(): Promise<boolean> {
  for (let i = 0; i < 2; i++) {
    try {
      const r = await fetch(SITE + "/release.json", { signal: AbortSignal.timeout(8000), headers: { "Cache-Control": "no-cache" } });
      if (r.ok) return true;
    } catch { /* second essai */ }
  }
  return false;
}

// ⚠️ À L'ÉCHELLE (2026-10-11) : la première version ne lisait que la PAGE 1 des
// comptes (1 000). Au 1 001ᵉ inscrit, le compte de l'éditeur pouvait sortir de
// cette page et les alertes cesser d'arriver sur son téléphone — EN SILENCE,
// le jour même où le trafic les rend indispensables. On parcourt donc les
// pages jusqu'à avoir trouvé chaque adresse autorisée (ou la fin de la liste),
// et on garde le résultat 10 min dans l'isolat (un bonus, jamais une garantie).
// ⚠️ ET CE PARCOURS NE PASSE PAS L'ÉCHELLE (2026-11-12). L'authentification rend les comptes du
// plus récent au plus ancien : le pilote, premier inscrit, est sur la DERNIÈRE page. À 100 000
// inscrits, sonner demandait cent lectures de mille comptes (≈ 100 Mo de JSON à décoder) — le
// délai d'une fonction y passe, et l'alerte ne part pas, le jour même où il y a du monde. Le
// cache de l'isolat (10 min) n'y change rien : chaque passage de pg_cron peut naître dans un neuf.
// Désormais le pilote se MARQUE lui-même : chaque appel qu'il fait derrière la porte (`autorise`
// sur un jeton validé) pose une ligne `pilotage_pilote` sous l'auteur système, que seule la clé de
// service écrit (RLS analytics_insert_own). Sonner relit ces marques — une lecture — et revérifie
// chaque compte dans l'authentification (une lecture par compte) : une marque n'ouvre AUCUN droit,
// elle évite un parcours. Un compte supprimé ou sorti de la liste n'est plus sonné ; une
// authentification qui ne répond pas laisse sonner le compte marqué (l'alerte d'abord : elle ne
// porte ni contenu ni donnée). Sans marque (pilote jamais venu depuis ce lot, second compte de
// PILOTAGE_EMAILS jamais venu), le parcours d'avant reste le repli. Banc : pilotage-chemins ㊳.
const EVT_PILOTE = "pilotage_pilote";
const RE_UID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
async function noterPilote(admin: Admin, uid: string) {
  try {
    if (!RE_UID.test(String(uid))) return;
    const id = await idGeste("pilote:" + uid, SECRET_GESTES);
    const { data, error } = await admin.from("analytics_events").select("id").eq("id", id).limit(1);
    if (error || (data && data.length)) return;
    await admin.from("analytics_events").insert({ id, user_id: "systeme:pilotage", event: EVT_PILOTE, properties: { uid } });
  } catch { /* un raccourci : sans lui, le parcours reste */ }
}
async function pilotesMarques(admin: Admin): Promise<{ uids: string[]; adresses: Set<string> }> {
  const candidats = new Set<string>();
  const rien = { uids: [] as string[], adresses: new Set<string>() };
  try {
    const { data, error } = await admin.from("analytics_events").select("properties").eq("event", EVT_PILOTE).eq("user_id", "systeme:pilotage").limit(50);
    if (error) return rien;
    for (const l of data || []) {
      const u = (l.properties as { uid?: unknown } | null)?.uid;
      if (typeof u === "string" && RE_UID.test(u)) candidats.add(u);
    }
  } catch { return rien; }
  // `adresses` : celles des comptes RELUS et autorisés. Un compte gardé sur une authentification
  // muette est sonné (un silence serait pire qu'une alerte de trop), mais son adresse n'est pas
  // prouvée : il ne dispense pas de chercher le pilote qui manquerait (contre-revue du 12/11).
  const uids: string[] = [];
  const adresses = new Set<string>();
  for (const uid of [...candidats].slice(0, 20)) {
    try {
      const { data, error } = await admin.auth.admin.getUserById(uid);
      if (error) { if (Number((error as { status?: number }).status) !== 404) uids.push(uid); continue; }
      const u = data && data.user;
      if (u && autorise(u, EXTRA)) { uids.push(uid); adresses.add(String(u.email).trim().toLowerCase()); }
    } catch { uids.push(uid); }
  }
  return { uids, adresses };
}
let cacheUidsPilotes: { at: number; uids: string[] } | null = null;
async function uidsPilotes(admin: Admin): Promise<string[]> {
  if (cacheUidsPilotes && cacheUidsPilotes.uids.length && Date.now() - cacheUidsPilotes.at < 600e3) return cacheUidsPilotes.uids;
  const attendus = new Set([COMPTE_PILOTE, ...EXTRA.split(",")].map((x) => x.trim().toLowerCase()).filter(Boolean));
  const marques = await pilotesMarques(admin);
  const uids: string[] = marques.uids;
  // Chaque adresse autorisée a son compte marqué ET relu : personne d'autre à chercher. (Une adresse
  // de PILOTAGE_EMAILS qui n'a pas de compte force le parcours à chaque isolat neuf : n'y mettre que
  // des comptes qui existent.)
  if (marques.adresses.size < attendus.size) {
    const trouves = new Set<string>();
    for (let page = 1; page <= 300; page++) {
      const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
      if (error) break;
      const lot = (data && data.users) || [];
      for (const u of lot) if (autorise(u, EXTRA)) { if (!uids.includes(u.id)) uids.push(u.id); trouves.add(String(u.email).trim().toLowerCase()); }
      if (lot.length < 1000 || trouves.size >= attendus.size) break;
    }
  }
  cacheUidsPilotes = { at: Date.now(), uids };
  return uids;
}

/** Notification sur les appareils de l'éditeur où PASSIO a les notifications activées. */
async function sonnerPilote(admin: Admin, titre: string, texte: string, opts: { essai?: boolean; manuel?: boolean } = {}): Promise<number> {
  const pub = Deno.env.get("VAPID_PUBLIC_KEY"), priv = Deno.env.get("VAPID_PRIVATE_KEY");
  if (!pub || !priv) return 0;
  webpush.setVapidDetails(Deno.env.get("VAPID_SUBJECT") || "mailto:passioadmin@gmail.com", pub, priv);
  const uids = await uidsPilotes(admin);
  if (!uids.length) return 0;
  const { data: toutes, error: es } = await admin.from("push_subscriptions").select("endpoint, subscription").in("user_id", uids).limit(MAX_ABONNEMENTS_LUS);
  if (es) console.warn("pilotage : abonnements illisibles " + String((es as { code?: string }).code || ""));
  const subs = (toutes || []).filter((l) => endpointPushSur(l.subscription));
  // Un pid ALÉATOIRE PAR APPAREIL : le service worker l'accuse après l'affichage
  // (_shared/reception.js) ; l'écran dit lequel a reçu, pas « envoyée ».
  const appareils: { pid: string | null; service: string; accepte: boolean }[] = [];
  let n = 0; const morts: string[] = [];
  await Promise.all(subs.map(async (s) => {
    const app = { pid: ACCUSE && !estApns(s.subscription) ? pidNeuf() : null, service: serviceDe(s.endpoint), accepte: false };
    appareils.push(app);
    const payload = JSON.stringify(avecAccuse({ type: "pilotage", titre, texte }, app.pid, ACCUSE));
    try { await envoyerPushBorne((a: unknown, b: unknown, c: unknown) => webpush.sendNotification(a as never, b as never, c as never), s.subscription, payload, { TTL: 3600, urgency: "high" }); n++; app.accepte = true; }
    catch (e) { const c = (e as { statusCode?: number })?.statusCode; if (c === 404 || c === 410) morts.push(s.endpoint); }
  }));
  // La note d'envoi part TOUJOURS — une mesure impossible se dit (« non
  // mesurée »), elle ne laisse pas l'écran « calme ». Elle ne retarde ni ne casse
  // l'alerte : elle est partie. Ni le titre ni le texte n'y entrent.
  // Alerte prise par le seul iPhone de l'application : il n'accuse rien — « non mesurée », pas « aucun appareil ».
  const iphoneSeul = n > 0 && !appareils.some((a) => a.pid && a.accepte);
  const mesure = es ? "abonnements_illisibles" : !ACCUSE ? "sans_adresse" : iphoneSeul ? "iphone_seul" : "ok";
  try {
    // `revision` : une mesure impossible se réessaie après le déploiement suivant
    // (essaiDu) ; `adresse` : pourquoi, en FORMES (jamais une clé).
    const { error: en } = await admin.from("analytics_events").insert({ user_id: "systeme:pilotage", event: EVT_ENVOI, properties: { genre: "pilotage", mesure, acceptes: n, appareils, revision: REVISION,
      ...(mesure === "sans_adresse" ? { adresse: ADRESSE.diag } : {}), ...(opts.essai ? { essai: true } : {}), ...(opts.manuel ? { manuel: true } : {}) } });
    if (en) console.warn("pilotage : note d'envoi refusée " + String((en as { code?: string }).code || ""));
  } catch { console.warn("pilotage : note d'envoi injoignable"); }
  // Un refus PERMANENT (404/410) oublie l'abonnement — geste du catalogue (politique).
  if (morts.length && autoriser(POLITIQUE, "purge_abonnements_morts").ok) { try { await admin.from("push_subscriptions").delete().in("endpoint", morts); } catch { /* */ } }
  return n;
}

// ─── ② État complet pour le téléphone ───────────────────────────────────────
async function etat(admin: Admin, frais = false) {
  if (frais && JETON_GH) cacheGh = null;
  const parts = {
    sante: lireSante(admin), utilisateurs: lireUtilisateurs(admin), activation: lireActivation(admin), signalements: lireSignalements(admin),
    github: lireGithub(), erreurs: lireErreurs7j(admin), capacite: lireCapacite(admin),
    disponibilite: lireDisponibilite(admin), alertes: lireAlertes(admin), reglages: lireReglages(admin),
    historique: lireHistorique(admin), croissance: lireCroissance(admin), seuils: lireSeuils(admin),
    parcours: lireParcours(admin), battement: lireBattement(admin), reception: lireReception(admin),
    relances: lireRelances(admin), fusionsArmees: lireFusionsArmees(admin), placesDues: lirePlacesDues(admin),
    remplissage: lireRemplissage(admin), canari: lireCanari(admin),
    // Le nombre seul : la liste se lit à la demande (action `connectes`).
    connectes: lireConnectesJour(admin).then(({ total, tronque, depuis }) => ({ total, tronque, depuis })),
    // Toute ouverture de l'app, avec ou sans compte (2026-11-27) : le nombre seul, la liste à la demande.
    ouvertures: lireOuverturesJour(admin).then(({ resume, tronque, depuis }) => ({ ...resume, tronque, depuis })),
  };
  const noms = Object.keys(parts) as (keyof typeof parts)[];
  const res = await Promise.allSettled(noms.map((k) => parts[k]));
  const out: Record<string, unknown> = { genereLe: new Date().toISOString() };
  const nonLus: string[] = [];
  // Pourquoi une partie n'a pas été lue, en une ligne bornée (codes HTTP,
  // délais) : « Non lu » sans raison laissait le pilote deviner.
  const erreursLecture: Record<string, string> = {};
  res.forEach((r, i) => {
    if (r.status === "fulfilled") out[noms[i]] = r.value;
    else { out[noms[i]] = null; nonLus.push(noms[i]); erreursLecture[noms[i]] = String((r.reason && (r.reason as { message?: string }).message) || r.reason || "erreur").slice(0, 120); }
  });
  out.nonLus = nonLus;
  out.erreursLecture = erreursLecture;
  out.relancesPossibles = JETON_GH ? Object.entries(RELANCES).map(([cle, v]) => ({ cle, libelle: v.libelle })) : [];
  // Ce qui agit seul, et pourquoi c'est éteint quand ça l'est (_shared/autonomie.js).
  out.autonomie = { reveilSentinelle: !!JETON_GH, retour: { mode: MODE_RETOUR, jeton: !!JETON_NETLIFY, proposition: await lireProposition(admin) } };
  out.gestesGithub = !!JETON_GH;
  // La politique d'automatisation en vigueur (2026-11-06) : ce que les machines font seules.
  out.politique = resumerPolitique();
  const maintenant = (out.utilisateurs as { maintenant?: Audience | null } | null)?.maintenant || null;
  out.aveugle = maintenant && maintenant.exact ? mesureAveugle(maintenant) : null;
  // Les tendances (2026-10-23) : chaque chiffre contre sa période précédente,
  // et les erreurs depuis la dernière mise en ligne contre la même durée avant.
  const u = out.utilisateurs as { inscritsSemaine?: number; inscritsSemainePrec?: number } | null;
  const er = out.erreurs as { total7?: number; total7Prec?: number } | null;
  out.tendances = {
    inscriptions: u ? tendance(u.inscritsSemaine, u.inscritsSemainePrec, true) : null,
    erreurs: er ? tendance(er.total7, er.total7Prec, false) : null,
  };
  // La bande passante estimée et la facture (2026-11-01) : les appareils de
  // 24 h viennent de `utilisateurs`, lus en parallèle de la capacité.
  const cap = out.capacite as { jauges?: Record<string, unknown>[]; cout?: unknown } | null;
  if (cap && Array.isArray(cap.jauges)) {
    const j24 = (out.utilisateurs as { aujourdhui?: Audience | null } | null)?.aujourdhui || null;
    const bp = j24 ? bandePassanteEstimee(j24.appareils) : null;
    if (bp != null) cap.jauges.push(...jauges({ bandePassante: bp }).filter((j) => j.cle === "bandePassante"));
    // La table de télémétrie (2026-11-21, T2) : sa jauge parmi les autres ; sa ligne « À faire » est à part (aFaire).
    const rp = out.remplissage as ReturnType<typeof remplissage> | null;
    if (rp) cap.jauges.push(jaugeRemplissage(rp));
    cap.cout = coutMensuel(cap.jauges);
  }
  try { out.miseEnLigne = await lireMiseEnLigne(admin, out.github as { runs?: { deploy?: RunResume | null } } | null); }
  catch (err) { out.miseEnLigne = null; nonLus.push("miseEnLigne"); erreursLecture.miseEnLigne = String((err as { message?: string })?.message || err).slice(0, 120); }
  // Les seuils du voyant, dits au pilote (2026-11-21, T3) : nombres absolus, et où serait le seuil proportionnel.
  out.echelle = resumeEchelle(connectes5(maintenant));
  const v = verdict(out as Parameters<typeof verdict>[0]);
  const dispo = out.disponibilite as { repond?: boolean } | null;
  if (dispo && dispo.repond === false) { v.couleur = "rouge"; v.titre = "Problème en cours"; v.raisons = ["le site ne répond pas", ...v.raisons.filter((x: string) => !/^Aucune/.test(x))]; }
  // Jamais de vert sans avoir tout lu : ce qui manque est dit (verdictAffiche), y compris ce
  // qu'une source lue n'a pas rendu en entier (GitHub : exécutions, issues au-delà des pages lues).
  out.verdict = verdictAffiche(v, nonLus, ((out.github as { partiel?: string[] } | null)?.partiel) || []);
  // Ce qui attend le pilote, en UNE liste triée par urgence (_shared/pilotage.js).
  // Une liste qui ne se construit pas n'emporte pas le reste : la page dit alors
  // « Liste indisponible », jamais « Rien à faire ».
  try { out.aFaire = aFaire(out); }
  catch (err) { out.aFaire = null; nonLus.push("aFaire"); erreursLecture.aFaire = String((err as { message?: string })?.message || err).slice(0, 120); }
  return out;
}

const ilYa = (ms: number) => new Date(Date.now() - ms).toISOString();
async function compter(q: PromiseLike<{ count: number | null; error: unknown }>): Promise<number> {
  const { count, error } = await q;
  if (error) throw error;
  return count ?? 0;
}

// Les comptes connectés (2026-11-21, T3) : `comptes_connectes` de l'appel à 300 s DÉJÀ fait (la veille
// pour ses signaux, l'écran pour `utilisateurs.maintenant`), et seulement s'il est EXACT (fonction SQL,
// identité serveur) — jamais le repli par lignes, qui compte des device_id qu'écrit le navigateur. Un
// second appel à 900 s refaisait tout le calcul lourd et retardait le verdict sans délai propre
// (contre-revue de B1). Une mesure sur 5 min, jamais une décision : inconnue, elle vaut null.
const connectes5 = (a: Audience | null | undefined): number | null => (a && a.exact ? a.connexions ?? null : null);

async function lireSante(admin: Admin) {
  const depuis = ilYa(15 * 60e3);
  const prod = () => admin.from("telemetry_events").select("id", { count: "exact", head: true }).eq("env", "production").gte("received_at", depuis);
  const [evenements15, erreursJs15, api5xx15, telemetrieMinute] = await Promise.all([
    // Le voyant et sa sourdine ne se pilotent plus avec des lignes écrites sans compte (audit 2026-11-06) :
    // `auth_uid` est posé par le serveur. Les erreurs d'un visiteur restent lisibles dans le pilotage et la Sentinelle.
    compter(prod()), compter(prod().eq("type", "error").not("auth_uid", "is", null)), compter(prod().eq("type", "api").gte("http_status", 500).not("auth_uid", "is", null)),
    // Toutes origines confondues : sous `trg_debit_global` (3 000 lignes/min),
    // au-delà, les lots sont REFUSÉS et chaque compteur ci-dessus sous-estime
    // la réalité. Sous `trg_debit_lot`, c'est un repère de charge ; ce qui rend
    // la veille aveugle se lit dans pilotage_audience (`estAveugle`).
    compter(admin.from("telemetry_events").select("id", { count: "exact", head: true }).gte("received_at", ilYa(60e3))),
  ]);
  const depuis24 = ilYa(24 * 3600e3);
  // Le NOMBRE se compte en base. Le classement des 300 dernières lignes qui l'accompagnait n'avait
  // plus aucun lecteur (2026-11-21, T3) : le pilote lit celui de `erreurs.details` (lireErreurs7j).
  const erreurs24h = await compter(admin.from("client_errors").select("id", { count: "exact", head: true }).gte("created_at", depuis24));
  // Les COMPTES serveur derrière ces lignes (2026-11-07) : une erreur et une
  // panne 5xx se remontent avec la clé anon, publique — dix lignes forgées
  // faisaient sonner rouge. Seule l'identité posée par le serveur (`auth_uid`)
  // compte ; une lecture en échec laisse le compte absent, et le rouge jouer.
  // Une liste TRONQUÉE ne prouve pas qu'il y a peu de comptes : inconnu, et l'alerte joue.
  type LigneCompte = { auth_uid: string; severity: string | null };
  const lignes = async (type: string, cinqCents: boolean): Promise<LigneCompte[] | null> => {
    let q = admin.from("telemetry_events").select("auth_uid,severity").eq("env", "production").eq("type", type).gte("received_at", depuis).not("auth_uid", "is", null);
    if (cinqCents) q = q.gte("http_status", 500);
    const { data: l, error: ec } = await q.limit(MAX_LIGNES_POSTGREST);
    return ec || (l || []).length >= MAX_LIGNES_POSTGREST ? null : (l || []) as LigneCompte[];
  };
  const distincts = (l: LigneCompte[] | null, garder: (x: LigneCompte) => boolean = () => true) => (l === null ? null : new Set(l.filter(garder).map((x) => x.auth_uid)).size);
  // Les AVERTISSEMENTS (2026-11-07) : ce que l'app a classé `warn` elle-même (une
  // coupure réseau, un repli) ; seuls et d'un seul compte, ils ne colorent plus l'écran (verdict).
  const [lErreurs, l5xx, avertJs15] = await Promise.all([lignes("error", false), lignes("api", true), compter(prod().eq("type", "error").eq("severity", "warn"))]);
  const comptesErreurs15 = distincts(lErreurs), comptes5xx15 = distincts(l5xx), comptesAvert15 = distincts(lErreurs, (x) => x.severity === "warn");
  return { evenements15, erreursJs15, avertJs15, api5xx15, comptesErreurs15, comptesAvert15, comptes5xx15, telemetrieMinute, erreurs24h };
}

async function lireErreurs7j(admin: Admin) {
  const erreurs = () => admin.from("client_errors").select("id", { count: "exact", head: true });
  const [{ data, error }, serie, total7, total7Prec] = await Promise.all([
    admin.from("client_errors").select("message,uid,created_at,ua,url").gte("created_at", ilYa(7 * 864e5)).order("created_at", { ascending: false }).limit(1000),
    serieComptee((debut, fin) => erreurs().gte("created_at", debut).lt("created_at", fin)),
    // La tendance (2026-10-23) : 7 jours glissants contre les 7 d'avant, comptés
    // en base (`purge_client_errors` garde 30 jours : les deux fenêtres existent).
    compter(erreurs().gte("created_at", ilYa(7 * 864e5))),
    compter(erreurs().gte("created_at", ilYa(14 * 864e5)).lt("created_at", ilYa(7 * 864e5))),
  ]);
  if (error) throw error;
  // Les DÉTAILS portent sur les 1 000 plus récentes (et le disent) ; la SÉRIE
  // est comptée jour par jour en base, jamais déduite d'une liste tronquée.
  return { serie, total7, total7Prec, details: detailsErreurs(data || []), detailsPartiels: (data || []).length >= MAX_LIGNES_POSTGREST };
}

// Les erreurs depuis la dernière mise en ligne RÉUSSIE, contre la même durée
// juste avant (fenetreMiseEnLigne, bornée à 7 jours). Sans GitHub lisible, la
// date de mise en ligne est inconnue : rien n'est compté, et c'est dit.
type RunResume = { etat?: string | null; conclusion?: string | null; le?: string | null };
async function lireMiseEnLigne(admin: Admin, etatGh: { runs?: { deploy?: RunResume | null } } | null) {
  const run = etatGh && etatGh.runs ? etatGh.runs.deploy || null : null;
  const f = fenetreMiseEnLigne(run);
  if (!f) return { le: null, etat: run ? (run.etat !== "completed" ? "en_cours" : run.conclusion || "inconnu") : "inconnu" };
  const erreurs = () => admin.from("client_errors").select("id", { count: "exact", head: true });
  const [apres, avant] = await Promise.all([
    compter(erreurs().gte("created_at", f.depuis)),
    compter(erreurs().gte("created_at", f.avantDebut).lt("created_at", f.depuis)),
  ]);
  return { le: f.le, etat: "ok", dureeMs: f.dureeMs, apres, avant, tendance: tendance(apres, avant, false) };
}

// Ce qui s'est passé (2026-10-23) : les derniers CHANGEMENTS du voyant notés par
// la veille (7 jours). Des raisons écrites par cette fonction, jamais un texte
// de tiers ; bornées quand même.
// Depuis le 2026-11-21 (T3), la veille réécrit aussi son état quand l'ensemble des raisons ROUGES change
// sous un rouge qui dure. Ces réécritures portent `motif: "codes"` et sont écartées EN BASE (un code qui
// clignote en écrirait douze par heure). Restent des lignes « rouge » de suite quand une sonnerie réécrit
// l'état (« Nouveau problème », rappel) : on garde la plus ancienne lue de chaque suite de même couleur ET
// même disponibilité — le passage au rouge, tant qu'il est parmi les lignes lues.
const HISTORIQUE_LU = 40;
async function lireHistorique(admin: Admin) {
  const { data, error } = await admin.from("analytics_events").select("properties,created_at").eq("event", "pilotage_etat")
    .eq("user_id", "systeme:pilotage").or("properties->>motif.is.null,properties->>motif.neq.codes")
    .gte("created_at", ilYa(7 * 864e5)).order("created_at", { ascending: false }).limit(HISTORIQUE_LU);
  if (error) throw error;
  const lignes = (data || []).map((r) => {
    const p = (r.properties || {}) as { couleur?: unknown; dispo?: unknown; raisons?: unknown };
    const couleur = ["vert", "orange", "rouge", "gris"].includes(String(p.couleur)) ? String(p.couleur) : "gris";
    return { le: r.created_at, couleur, dispo: p.dispo !== false, raisons: (Array.isArray(p.raisons) ? p.raisons : []).slice(0, 3).map((x) => String(x).slice(0, 160)) };
  });
  return lignes.filter((l, i) => { const avant = lignes[i + 1]; return !avant || avant.couleur !== l.couleur || avant.dispo !== l.dispo; }).slice(0, 12);
}

async function lireUtilisateurs(admin: Admin) {
  // ⚠️ À L'ÉCHELLE (2026-10-11) : tout se COMPTE en base. L'ancienne lecture
  // « limite 5 000 » rendait en réalité 1 000 lignes au plus (max-rows de
  // PostgREST) : au-delà de 1 000 inscriptions par semaine, le téléphone
  // affichait 1 000, et la série du jour en perdait — sans un mot.
  const profils = () => admin.from("profiles").select("id", { count: "exact", head: true });
  const [total, jour, semaine, semainePrec, serieInscriptions] = await Promise.all([
    compter(profils()),
    compter(profils().gte("created_at", ilYa(864e5))),
    compter(profils().gte("created_at", ilYa(7 * 864e5))),
    // La semaine d'avant (2026-10-23) : la tendance des inscriptions.
    compter(profils().gte("created_at", ilYa(14 * 864e5)).lt("created_at", ilYa(7 * 864e5))),
    serieComptee((debut, fin) => profils().gte("created_at", debut).lt("created_at", fin)),
  ]);
  // Le PUBLIC seulement (2026-10-05) : robots, émulations et appareils de
  // l'équipe sortent de « en ligne » et « 24 h » (compterAudience, _shared).
  // `trafic` est lu par PostgREST (`meta->>trafic`) : la meta entière n'est
  // pas rapatriée pour 5 000 lignes.
  // Isolées (contre-revue) : à l'échelle, la passe de 24 h peut dépasser le
  // statement_timeout ; elle devient « non mesurée » sans emporter le total,
  // les inscriptions et la fenêtre de 5 min.
  const [m5, j24] = await Promise.allSettled([audience(admin, 300), audience(admin, 86400)]);
  const maintenant = m5.status === "fulfilled" ? m5.value : null, aujourdhui = j24.status === "fulfilled" ? j24.value : null;
  return { total, inscritsJour: jour, inscritsSemaine: semaine, inscritsSemainePrec: semainePrec, serieInscriptions, maintenant, aujourdhui };
}

// Série « par jour » COMPTÉE en base (7 requêtes HEAD), mêmes jours que
// `serieJours` : jamais déduite d'une liste que max-rows a pu tronquer.
async function serieComptee(q: (debut: string, fin: string) => PromiseLike<{ count: number | null; error: unknown }>) {
  const jours = bornesJours(7);
  const n = await Promise.all(jours.map((j) => compter(q(j.debut, j.fin))));
  return jours.map((j, i) => ({ jour: j.jour, n: n[i] }));
}

// Audience d'une fenêtre (2026-10-11). D'abord `pilotage_audience` (comptage
// DISTINCT en base, exact à toute échelle) ; tant que la migration n'est pas
// appliquée, repli sur l'ancienne lecture de lignes — qui ne voit que les
// 1 000 dernières (max-rows) et le DIT (`tronque`), au lieu d'afficher un
// plafond comme une mesure. `connexions` = COMPTES distincts par `auth_uid`
// (seuls les comptes ouvrent le temps réel depuis le 2026-09-20 ; public ou
// non : un robot connecté consomme une connexion comme un autre).
// `comptes5xx15` = comptes distincts touchés par une réponse ≥ 500 en 15 min.
// Ces deux-là pilotent le délestage : ils ne comptent que l'identité posée par
// le SERVEUR, jamais un `user_id` ou un `device_id` écrits par le client.
type Audience = {
  comptes: number; appareils: number; horsPublic: number; connexions: number | null; comptes5xx15: number | null;
  echecs30: number | null; saturation: number | null; saturationAveugle: number | null; saturationPlafond: number | null;
  exact: boolean; tronque: boolean;
};
const nombre = (x: unknown) => (x == null || !Number.isFinite(Number(x)) ? null : Number(x));
async function audience(admin: Admin, secondes: number): Promise<Audience> {
  const { data, error } = await admin.rpc("pilotage_audience", { p_secondes: secondes });
  if (!error && data && typeof data === "object") {
    const d = data as Record<string, unknown>;
    return { comptes: nombre(d.comptes) || 0, appareils: nombre(d.appareils) || 0, horsPublic: nombre(d.hors_public) || 0,
      connexions: nombre(d.comptes_connectes), comptes5xx15: nombre(d.comptes_5xx_15min), echecs30: nombre(d.comptes_echecs_30min),
      saturation: nombre(d.saturation_minute_max), saturationAveugle: nombre(d.saturation_aveugle),
      saturationPlafond: nombre(d.saturation_plafond), exact: true, tronque: false };
  }
  if (error && !estObjetAbsent(error)) throw error;
  const { data: lignes, error: e2 } = await admin.from("telemetry_events").select("user_id,device_id,platform,connection,trafic:meta->>trafic")
    .eq("env", "production").gte("received_at", ilYa(secondes * 1000)).order("received_at", { ascending: false }).limit(MAX_LIGNES_POSTGREST);
  if (e2) throw e2;
  const l = lignes || [];
  const conn = new Set(l.filter((r) => r.user_id && r.device_id).map((r) => r.device_id)).size;
  return { ...compterAudience(l), connexions: conn, comptes5xx15: null, echecs30: null, saturation: null, saturationAveugle: null, saturationPlafond: null, exact: false, tronque: l.length >= MAX_LIGNES_POSTGREST };
}

// ─── Réglages distants (2026-10-11) ─────────────────────────────────────────
// `public.reglages_distants` : lisible par tous (les appareils le relisent
// toutes les 5 min), écrite ICI seulement (service_role). Logique et bornes :
// _shared/reglages.js. Table absente (migration pas encore appliquée) : la
// lecture rend `absente: true`, l'écriture le dit, la veille n'y touche pas.
const MIGRATION_REGLAGES = "migrations/migration_reglages_distants_2026-10-11.sql";
async function lireLignesReglages(admin: Admin) {
  const { data, error } = await admin.from("reglages_distants").select("cle,valeur,pose_par,motif,maj");
  if (error) { if (estObjetAbsent(error)) return null; throw error; }
  return data || [];
}
async function lireReglages(admin: Admin) {
  const lignes = await lireLignesReglages(admin);
  if (!lignes) return { absente: true, migration: MIGRATION_REGLAGES, coupuresPossibles: COUPURES_AUTORISEES };
  return { absente: false, ...resumerReglages(lignes), coupuresPossibles: COUPURES_AUTORISEES };
}

async function delestageAuto(admin: Admin, a: Audience | null, rp: { comptes?: string | null } | null = null) {
  const pol = autoriser(POLITIQUE, "delestage_auto");
  if (!pol.ok) return { raison: "politique:" + pol.raison };
  const lignes = await lireLignesReglages(admin);
  if (!lignes) return { absente: true };
  const ligne = lignes.find((l) => l.cle === "delestage") || null;
  const actuel = ligne ? { niveau: (ligne.valeur as { niveau?: number })?.niveau, pose_par: ligne.pose_par, maj: ligne.maj } : null;
  // ⚠️ SEULE la mesure EXACTE (pilotage_audience) pilote : le repli par lignes
  // compte des `device_id` écrits par le client — un levier qu'un seul compte
  // pourrait tenir pour ralentir toute la production. Pas de mesure = rien ne
  // bouge (decideDelestage le garantit).
  let pctConnexions: number | null = null, comptes5xx15: number | null = null, aveugle = false;
  if (a && a.exact) {
    pctConnexions = a.connexions == null ? null : Math.round((a.connexions / PLAFONDS.connexions.plafond) * 1000) / 10;
    comptes5xx15 = a.comptes5xx15;
    aveugle = estAveugle(a);
  }
  // La table au palier 2 des comptes (ou fermée pour eux) n'écrit plus leurs battements : les connexions
  // comptées BAISSENT sans que la charge baisse. Même sens que l'aveuglement : on peut monter, pas descendre.
  if (remplissageAveugle(rp)) aveugle = true;
  const d = decideDelestage(actuel, { pctConnexions, comptes5xx15, aveugle });
  if (!d.changer) return { niveau: d.niveau };
  const { error } = await admin.from("reglages_distants").upsert({
    cle: "delestage", valeur: { niveau: d.niveau }, pose_par: "veille", motif: normaliserMotif(d.motif), maj: new Date().toISOString(),
  }, { onConflict: "cle" });
  if (error) throw error;
  try { await admin.from("analytics_events").insert({ user_id: "systeme:pilotage", event: "delestage_auto", properties: { niveau: d.niveau, pctConnexions, comptes5xx15, aveugle } }); } catch { /* */ }
  await sonnerPilote(admin, d.niveau > (actuel?.niveau || 0) ? `🛡️ Délestage automatique : niveau ${d.niveau}` : `✅ Délestage ${d.niveau ? "allégé : niveau " + d.niveau : "levé"}`, d.motif || "");
  return { niveau: d.niveau, change: true };
}

// Geste du pilote. `valeur: null` LÈVE le réglage (pour le délestage : rend la
// main à la veille). La valeur est revalidée ici, jamais crue du téléphone.
async function poserReglage(admin: Admin, corps: Record<string, unknown>) {
  const cle = String(corps.cle || "");
  if (!CLES_REGLAGES.includes(cle)) return json({ error: "Réglage inconnu." }, 400);
  const motif = normaliserMotif(corps.motif) || "Posé depuis le pilotage téléphone";
  const lignes = await lireLignesReglages(admin).catch(() => undefined);
  if (lignes === undefined) return json({ error: "Réglages illisibles." }, 502);
  if (lignes === null) return json({ error: `La table des réglages n'existe pas encore : appliquer ${MIGRATION_REGLAGES}.` }, 503);
  if (corps.valeur === null) {
    const { error } = await admin.from("reglages_distants").delete().eq("cle", cle);
    if (error) return json({ error: "Écriture refusée." }, 502);
    await journaliserReglage(admin, cle, null);
    return json({ ok: true, message: cle === "delestage" ? "Délestage rendu à la veille automatique." : "Réglage levé : les appareils le verront sous 5 min." });
  }
  const n = normaliserReglage(cle, corps.valeur);
  if (n.erreur) return json({ error: n.erreur }, 400);
  const { error } = await admin.from("reglages_distants").upsert({ cle, valeur: n.valeur, pose_par: "pilote", motif, maj: new Date().toISOString() }, { onConflict: "cle" });
  if (error) return json({ error: "Écriture refusée." }, 502);
  await journaliserReglage(admin, cle, n.valeur);
  return json({ ok: true, message: "Réglage posé : les appareils le verront sous 5 min." });
}
// Journal des gestes : QUOI a été posé, jamais l'adresse de qui (un seul pilote).
async function journaliserReglage(admin: Admin, cle: string, valeur: unknown) {
  try { await admin.from("analytics_events").insert({ user_id: "systeme:pilotage", event: "reglage_pilote", properties: { cle, valeur } }); } catch { /* */ }
}

// ─── Réveil de la Sentinelle (_shared/autonomie.js) ─────────────────────────
// La veille tient la minute ; le cron GitHub de la Sentinelle est servi 3 à 4
// fois par jour (d'où aussi la cadence, plus bas). Des échecs chez ≥ 2 comptes de plus de 24 h en 30 min
// (comptés EN BASE : `comptes_echecs_30min` de pilotage_audience), aucune
// enquête en cours, pas de pause, pas de run récent → workflow_dispatch.
// Plafonné à 2 réveils par heure et 12 par jour EN BASE.
type GhEtat = { issues?: { pr: boolean; labels: string[] }[]; runs?: { sentinelle?: { etat?: string; le?: string } | null }; pause?: boolean };
// ⚠️ Le paramètre ne s'appelle PAS `gh` : il masquerait la fonction `gh()`
// qui parle à GitHub, et le dispatch lèverait « gh is not a function ».
type ParcoursVeille = { parcours?: { id: string; etat: string; panneConfirmee?: boolean; comptesEchecAnciens?: number }[] } | null;
async function reveillerSentinelle(admin: Admin, etatGh: GhEtat | null, a: Audience | null, pc: ParcoursVeille = null) {
  if (!JETON_GH) return { inactif: true };
  if (!etatGh || !Array.isArray(etatGh.issues)) return { illisible: true };
  const pol = autoriser(POLITIQUE, "reveil_sentinelle", { pause: !!etatGh.pause });
  if (!pol.ok) return { raison: "politique:" + pol.raison };
  // Deux sources d'échecs, et la plus forte décide (2026-11-06) :
  //  · erreurs et refus comptés en BASE (pilotage_audience, comptes de > 24 h) ;
  //  · un parcours en PANNE CONFIRMÉE (_shared/parcours.js, confirmerPannes dans
  //    lireParcoursVeille) — un refus en HTTP 200 n'est ni une erreur JS ni un
  //    appel en échec : sans cette source, il ne réveillait personne. Ses
  //    comptes ont été relus dans l'authentification (même règle que
  //    pilotage_audience : confirmés, créés depuis plus de 24 h) — dix comptes
  //    neufs ne lancent rien.
  const enPanne = pc && Array.isArray(pc.parcours) ? pc.parcours.filter((p) => p && p.etat === "panne" && p.panneConfirmee === true) : [];
  const comptesParcours = enPanne.reduce((m, p) => Math.max(m, Number(p.comptesEchecAnciens) || 0), 0);
  const mesure = a && a.exact && a.echecs30 != null ? a.echecs30 : null;
  if (mesure == null && !comptesParcours) return { raison: "mesure_absente" };
  const d = doitReveillerSentinelle({ pause: !!etatGh.pause, enquetes: enquetesEnCours(etatGh.issues), dernierRun: (etatGh.runs && etatGh.runs.sentinelle) || null, comptesErreurs: Math.max(mesure || 0, comptesParcours) });
  if (!d.reveiller) return { raison: d.raison };
  const plafond = await verifierPlafondEnBase(admin, "systeme:sentinelle-reveil", "sentinelle-reveil", { parMinute: 1, parHeure: 2 });
  if (!plafond.ok) return { raison: "plafond" };
  const { count: reveils24h, error: er } = await admin.from("analytics_events").select("id", { count: "exact", head: true })
    .eq("event", EVT.reveil).eq("user_id", "systeme:pilotage").gte("created_at", ilYa(864e5));
  if (er || reveilsEpuises(reveils24h ?? NaN)) return { raison: "quota_du_jour" };
  const r = await gh(`/repos/${DEPOT}/actions/workflows/${RELANCES.sentinelle.fichier}/dispatches`, { method: "POST", body: JSON.stringify({ ref: "main" }) });
  if (r.status !== 204) return { raison: "refus_github_" + r.status };
  cacheGh = null;
  const parcoursEnPanne = comptesParcours >= REVEIL.comptesMin ? enPanne.map((p) => p.id).slice(0, 5) : [];
  try { await admin.from("analytics_events").insert({ user_id: "systeme:pilotage", event: EVT.reveil, properties: { raison: d.raison, parcours: parcoursEnPanne } }); } catch { /* */ }
  return { lance: true };
}

// ─── La cadence de la Sentinelle (2026-11-21, _shared/autonomie.js ③) ────────
// Son cron horaire est servi 3,7 fois par jour (écart médian 6,5 h) : la veille, tenue à la
// minute par pg_cron, relance le MÊME passage dès que le dernier est terminé depuis
// une heure. Rien d'autre ne change : le passage lit, classe, et n'ouvre une
// enquête que sous ses propres règles. Ce qui sort vers GitHub : `ref: main`, rien d'autre.
async function cadencerSentinelle(admin: Admin, etatGh: GhEtat | null, reveil: Record<string, unknown> | null) {
  if (!JETON_GH) return { inactif: true };
  // Un réveil INTERROMPU (délai de 10 s, exception) a peut-être été accepté par GitHub : on
  // n'empile pas un second passage, la veille suivante (5 min) tranchera (contre-revue de #1007).
  if (reveil && (reveil.lance || reveil.erreur)) return { raison: "reveil" };
  if (!etatGh || !etatGh.runs) return { illisible: true };
  const pol = autoriser(POLITIQUE, "cadence_sentinelle", { pause: !!etatGh.pause });
  if (!pol.ok) return { raison: "politique:" + pol.raison };
  const d = doitCadencerSentinelle({ pause: !!etatGh.pause, dernierRun: etatGh.runs.sentinelle || null });
  if (!d.relancer) return { raison: d.raison };
  // Plafond EN BASE, atomique (plafond_consommer) : deux veilles qui se chevauchent,
  // ou une lecture de GitHub encore en cache, ne relancent pas deux fois dans l'heure.
  const plafond = await verifierPlafondEnBase(admin, "systeme:sentinelle-cadence", "sentinelle-cadence", { parMinute: 1, parHeure: CADENCE.parHeure });
  if (!plafond.ok) return { raison: "plafond" };
  const r = await gh(`/repos/${DEPOT}/actions/workflows/${RELANCES.sentinelle.fichier}/dispatches`, { method: "POST", body: JSON.stringify({ ref: "main" }) });
  if (r.status !== 204) return { raison: "refus_github_" + r.status };
  cacheGh = null;
  try { await admin.from("analytics_events").insert({ user_id: "systeme:pilotage", event: EVT.cadence, properties: { raison: d.raison } }); } catch { /* */ }
  return { lance: true };
}

/** Ce compte est-il confirmé et créé depuis au moins `ancienneteMs` ? Illisible = non. */
async function estCompteAncien(admin: Admin, uid: string, ancienneteMs: number): Promise<boolean> {
  try {
    const { data, error } = await admin.auth.admin.getUserById(uid);
    const u = !error && data ? data.user : null;
    return !!(u && u.email_confirmed_at && Date.now() - dateUtc(u.created_at) >= ancienneteMs);
  } catch { return false; }
}

// ─── Parcours critiques (2026-11-06, _shared/parcours.js) ───────────────────
// Les lignes `flow` de la télémétrie, lues PAR PAGES (max-rows = 1 000) et
// bornées : au-delà de PARCOURS_PAGES_MAX pages, le bilan porte sur les plus
// récentes et le DIT (`tronque`). Le voyant juge l'heure écoulée ; l'écran
// montre aussi la journée. Ce qui sort vers le téléphone : des NOMBRES et des
// codes fermés — jamais une identité, jamais un texte écrit par un client.
const PARCOURS_PAGES_MAX = 5;
const PARCOURS_VOYANT_MS = 60 * 60e3;
async function lireLignesFlux(admin: Admin, fenetreMs: number) {
  const depuis = ilYa(fenetreMs);
  const lignes: Record<string, unknown>[] = [];
  for (let page = 0; page < PARCOURS_PAGES_MAX; page++) {
    const { data, error } = await admin.from("telemetry_events")
      // Les SEULES clés utiles de `meta`, à plat : un `meta` hostile peut peser des
      // mégaoctets (revue adversariale). Et jamais une ligne sans identité serveur :
      // elle ne pèse rien, et un flot anonyme repoussait l'heure réelle hors des pages.
      .select("event_id,correlation_id,action,status,auth_uid,received_at,client_ts,app_version,flow_action:meta->>flow_action,step:meta->>step,rc:meta->>rc,synthetic:meta->>synthetic,trafic:meta->>trafic")
      .eq("type", "flow").eq("env", "production").gte("received_at", depuis).not("auth_uid", "is", null)
      .order("received_at", { ascending: false }).order("id", { ascending: false })
      .range(page * MAX_LIGNES_POSTGREST, (page + 1) * MAX_LIGNES_POSTGREST - 1);
    if (error) throw error;
    const lot = (data || []) as Record<string, unknown>[];
    lignes.push(...lot);
    if (lot.length < MAX_LIGNES_POSTGREST) return { lignes, tronque: false };
  }
  return { lignes, tronque: true };
}
// Une panne ne sonne que CONFIRMÉE (revues du 2026-11-06). Pour chaque parcours
// CANDIDAT (assez d'échecs chez assez de comptes, quel que soit son taux), on
// relit dans l'authentification un échantillon TIRÉ AU HASARD (`melanger`) des
// comptes en échec ET des comptes sans échec : la part des comptes ANCIENS
// (confirmés, > 24 h, comme le réveil) se juge des deux côtés, et une nuée de
// comptes neufs qui réussissent ne cache plus une panne (`confirmerPannes`).
// Lectures par lots de 10, chacune bornée à 3 s, budget commun par passage ; un
// compte que le budget n'a pas permis de relire est « non relu », jamais « neuf ».
// `confirmerPannes` retire ensuite les identités : rien de nominatif ne sort.
const RELECTURES_PAR_COTE = 20;
const RELECTURES_PAR_PASSAGE = 120;
const delaiBorne = <T,>(p: Promise<T>, ms: number, sinon: T) => Promise.race([p, new Promise<T>((r) => setTimeout(() => r(sinon), ms))]);
async function confirmer(admin: Admin, ...bilans: Record<string, unknown>[]) {
  const vus = new Map<string, boolean>();
  const nonLus = new Set<string>();
  let budget = RELECTURES_PAR_PASSAGE;
  const aLire: string[] = [];
  for (const b of bilans) {
    for (const c of comptesAVerifier(b)) {
      for (const cote of [c.F, c.N]) {
        const tires = melanger(cote).filter((u: string) => !vus.has(u) && !aLire.includes(u));
        for (const [i, uid] of tires.entries()) {
          if (i < RELECTURES_PAR_COTE && budget > 0) { aLire.push(uid); budget--; } else nonLus.add(uid);
        }
      }
    }
  }
  // Lots de 4 (10 avant le 2026-12-12) : le délai de 3 s part à l'appel, pas à la prise de place dans la
  // file des requêtes (bornerFetch, 8 de front) — un lot plus large que la file y aurait fait attendre ses
  // derniers comptes, compteur lancé, et une panne rouge serait tombée en « vérification incomplète ».
  for (let i = 0; i < aLire.length; i += 4) {
    const lot = aLire.slice(i, i + 4);
    const r = await Promise.all(lot.map((uid) => delaiBorne(estCompteAncien(admin, uid, REVEIL.ancienneteMinMs), 3000, null as boolean | null)));
    lot.forEach((uid, k) => { if (r[k] === null) nonLus.add(uid); else vus.set(uid, r[k] as boolean); });
  }
  const anciens = new Set([...vus].filter(([, ok]) => ok).map(([uid]) => uid));
  const verifies = new Set(vus.keys());
  return bilans.map((b) => confirmerPannes(b, { anciens, verifies, nonLus }));
}
async function lireParcours(admin: Admin) {
  const { lignes, tronque } = await lireLignesFlux(admin, 864e5);
  const maintenant = Date.now();
  const [jour, recent] = await confirmer(admin,
    bilanParcours(lignes, { maintenant, fenetreMs: 864e5, garderComptes: true }),
    bilanParcours(lignes, { maintenant, fenetreMs: PARCOURS_VOYANT_MS, depuisMs: maintenant - PARCOURS_VOYANT_MS, garderComptes: true }));
  return { ...jour, tronque, couverture: couvertureParcours(jour), recent: { fenetreMs: PARCOURS_VOYANT_MS, parcours: recent.parcours } };
}
async function lireParcoursVeille(admin: Admin) {
  const { lignes, tronque } = await lireLignesFlux(admin, PARCOURS_VOYANT_MS);
  const [b] = await confirmer(admin, bilanParcours(lignes, { maintenant: Date.now(), fenetreMs: PARCOURS_VOYANT_MS, garderComptes: true }));
  return { ...b, tronque };
}

// ─── Battement de la veille (2026-11-06, _shared/battement.js) ──────────────
async function battre(admin: Admin, contenu: Record<string, unknown>) {
  const { data, error } = await admin.from("analytics_events").select("created_at").eq("event", BATTEMENT)
    .eq("user_id", AUTEUR_BATTEMENT).order("created_at", { ascending: false }).limit(1);
  if (error) return { ecrit: false, erreur: String(error.message || error).slice(0, 120) };
  const dernier = data && data[0] ? dateUtc(data[0].created_at) : NaN;
  if (Number.isFinite(dernier) && Date.now() - dernier < BATTEMENT_TOUTES_MS) return { ecrit: false, raison: "recent" };
  const { error: ei } = await admin.from("analytics_events").insert({ user_id: AUTEUR_BATTEMENT, event: BATTEMENT, properties: contenu });
  if (ei) return { ecrit: false, erreur: String(ei.message || ei).slice(0, 120) };
  // Ses propres marques seulement : l'événement ET l'auteur système (runbook purge_battements).
  if (autoriser(POLITIQUE, "purge_battements").ok) {
    try { await admin.from("analytics_events").delete().eq("event", BATTEMENT).eq("user_id", AUTEUR_BATTEMENT).lt("created_at", ilYa(7 * 864e5)); } catch { /* */ }
  }
  return { ecrit: true };
}
async function lireBattement(admin: Admin) {
  const [{ data, error }, n24] = await Promise.all([
    admin.from("analytics_events").select("properties,created_at").eq("event", BATTEMENT).eq("user_id", AUTEUR_BATTEMENT)
      .order("created_at", { ascending: false }).limit(1),
    compter(admin.from("analytics_events").select("id", { count: "exact", head: true }).eq("event", BATTEMENT).eq("user_id", AUTEUR_BATTEMENT).gte("created_at", ilYa(864e5))),
  ]);
  if (error) throw error;
  return resumerBattement(data && data[0] ? data[0] : null, n24);
}
// ─── fin réveil

// ─── Retour arrière (_shared/autonomie.js) ──────────────────────────────────
// Jeton Netlify posé : dans les 90 min d'une mise en ligne, un échec NOUVEAU
// chez ≥ 5 comptes de plus de 7 jours (compté en base) ouvre une issue et sonne
// le téléphone. Le pilote demande un APERÇU (version servie → version qui sera
// remise), confirme, et la fonction remet CETTE version-là — revalidée ici.
// JAMAIS de retrait automatique. Le geste est JOURNALISÉ AVANT d'être fait ; le
// verdict est ce que le SITE sert ensuite, pas ce que l'API répond (contrat de
// scripts/rollback-netlify.mjs).
function netlify(chemin: string, init: RequestInit = {}) {
  // Un délai TOUJOURS : une API qui accepte la connexion sans répondre ne doit
  // ni suspendre la veille ni laisser le pilote devant un bouton muet.
  return fetch("https://api.netlify.com/api/v1" + chemin, { signal: AbortSignal.timeout(10000), ...init,
    headers: { Authorization: `Bearer ${JETON_NETLIFY}`, "Content-Type": "application/json", ...(init.headers || {}) } });
}
async function releaseDe(base: string): Promise<{ commit?: string } | null> {
  try {
    const r = await fetch(base + "/release.json", { signal: AbortSignal.timeout(8000), headers: { "Cache-Control": "no-cache" } });
    return r.ok ? await r.json() : null;
  } catch { return null; }
}
type Deploiement = { id: string; context?: string; state?: string; deploy_ssl_url?: string; published_at?: string; created_at?: string };
// La version qui SERAIT remise, sans rien toucher : partagée par l'aperçu et le
// geste. Pagine comme scripts/rollback-netlify.mjs (les aperçus de PR occupent
// la liste) et saute les versions retirées dans les 24 h (`de_deploy` des
// marques) : un retour puis un redéploiement ne remet pas la version cassée.
async function lirePrecedent(admin: Admin) {
  const rs = await netlify(`/sites/${SITE_NETLIFY}`);
  if (!rs.ok) return { erreur: "netlify_" + rs.status };
  const site = await rs.json();
  const courant = site && site.published_deploy as Deploiement | undefined;
  if (!courant || !courant.id) return { erreur: "courant_inconnu" };
  const { data: marques, error } = await admin.from("analytics_events").select("properties").eq("event", EVT.manuel)
    .eq("user_id", "systeme:pilotage").gte("created_at", ilYa(RETOUR.exclusionMs)).limit(100);
  if (error) return { erreur: "journal_illisible" };
  const exclus = new Set((marques || []).map((m) => m.properties && (m.properties as { de_deploy?: unknown }).de_deploy).filter((x): x is string => typeof x === "string"));
  const prods: Deploiement[] = [];
  for (let page = 1; page <= RETOUR.pagesMax; page++) {
    const rd = await netlify(`/sites/${SITE_NETLIFY}/deploys?per_page=${RETOUR.parPage}&page=${page}`);
    if (!rd.ok) return { erreur: "netlify_deploys_" + rd.status };
    const l = await rd.json();
    prods.push(...deploiementsProduction(l));
    if (!continuerPagination(l, RETOUR.parPage, prods, courant.id, exclus)) break;
  }
  const choix = choisirPrecedent(prods, courant.id, exclus);
  if (!choix.cible) return { erreur: "precedent_" + choix.erreur };
  const cible = prods.find((d) => d.id === choix.cible)!;
  const base = /^https:\/\/[a-z0-9-]+--[a-z0-9-]+\.netlify\.app$/.test(String(cible.deploy_ssl_url || "")) ? cible.deploy_ssl_url! : `https://${cible.id}--passio-app.netlify.app`;
  const [avant, remise] = await Promise.all([releaseDe(SITE), releaseDe(base)]);
  const versionRemise = remise && typeof remise.commit === "string" && /^[0-9a-f]{7,40}$/.test(remise.commit) ? remise.commit : null;
  if (!versionRemise) return { erreur: "precedent_illisible" };   // on ne restaure pas ce qu'on ne sait pas vérifier
  if (avant && avant.commit === versionRemise) return { erreur: "precedent_identique" };
  return {
    courant: { id: courant.id, commit: avant && typeof avant.commit === "string" ? avant.commit : null, publie: courant.published_at || courant.created_at || null },
    cible: { id: cible.id, commit: versionRemise, publie: cible.published_at || cible.created_at || null },
  };
}
// L'aperçu du pilote : ce qui tourne, ce qui serait remis. Rien n'est touché.
async function retourApercu(admin: Admin) {
  if (!JETON_NETLIFY) return json({ error: "Geste indisponible : le secret PILOTAGE_NETLIFY_TOKEN n'est pas posé sur la fonction." }, 501);
  const p = await lirePrecedent(admin);
  if ("erreur" in p) return json({ error: "Aucune version à remettre : " + p.erreur }, 409);
  return json({ ok: true,
    courant: { commit: commitCourt(p.courant.commit), publie: p.courant.publie },
    cible: { id: p.cible.id, commit: commitCourt(p.cible.commit), publie: p.cible.publie } });
}
// Le geste lui-même. ⚠️ CONCURRENCE (revues du 2026-10-12 et 13) : un double
// appui retirerait DEUX versions — le second lirait la version remise comme
// « courante ». Verrous : un geste réussi ferme le bouton 10 min ; la cible
// doit être celle de l'APERÇU que le pilote a confirmé ; deux appels
// SIMULTANÉS écrivent la même clé primaire (idGeste, HMAC sous secret serveur)
// et la base refuse le second ; la version servie est relue juste avant la
// restauration. Un geste qui échoue avant la restauration efface sa marque.
async function remettrePrecedent(admin: Admin, cibleDemandee: string) {
  const { data: recents, error: er } = await admin.from("analytics_events").select("id").eq("event", EVT.manuel)
    .eq("user_id", "systeme:pilotage").gte("created_at", ilYa(RETOUR.entreDeuxGestesMs)).limit(1);
  if (er) return { erreur: "journal_illisible" };
  if (recents && recents.length) return { erreur: "retour_recent" };
  const p = await lirePrecedent(admin);
  if ("erreur" in p) return p;
  if (p.cible.id !== cibleDemandee) return { erreur: "cible_changee" };
  const id = await idGeste(`${EVT.manuel}:${p.courant.id}:${Math.floor(Date.now() / 3600e3)}`, SECRET_GESTES);
  const { error: ej } = await admin.from("analytics_events").insert({ id, user_id: "systeme:pilotage", event: EVT.manuel,
    properties: { vers: commitCourt(p.cible.commit), cible: p.cible.id, de: commitCourt(p.courant.commit), de_deploy: p.courant.id } });
  // Sans marque, pas de geste : rien ne garantirait qu'il ne se rejoue pas.
  if (ej) return { erreur: (ej as { code?: string }).code === "23505" ? "retour_en_cours" : "journal_refuse" };
  const annuler = async (raison: string) => {
    try { await admin.from("analytics_events").delete().eq("id", id); } catch { /* */ }
    try { await admin.from("analytics_events").insert({ user_id: "systeme:pilotage", event: EVT.echec, properties: { raison } }); } catch { /* */ }
    return { erreur: raison };
  };
  try {
    const rs2 = await netlify(`/sites/${SITE_NETLIFY}`);
    const encore = rs2.ok ? await rs2.json() : null;
    if (!encore || !encore.published_deploy || encore.published_deploy.id !== p.courant.id) return await annuler("courant_change");
  } catch { return await annuler("netlify_injoignable"); }
  let rr: Response;
  try { rr = await netlify(`/sites/${SITE_NETLIFY}/deploys/${p.cible.id}/restore`, { method: "POST" }); }
  catch {
    // La demande est peut-être partie : la marque reste (bouton fermé 10 min),
    // et le pilote est prévenu qu'il doit regarder ce que le site sert.
    try { await admin.from("analytics_events").insert({ user_id: "systeme:pilotage", event: EVT.incertain, properties: { cible: p.cible.id } }); } catch { /* */ }
    return { erreur: "restore_incertain" };
  }
  if (!rr.ok) return await annuler("restore_" + rr.status);
  let confirme = false;
  for (let i = 0; i < 10 && !confirme; i++) {
    const s2 = await releaseDe(SITE);
    confirme = !!(s2 && s2.commit === p.cible.commit);
    if (!confirme) await attendre(2000);
  }
  return { cible: p.cible.id, versionRemise: p.cible.commit, confirme };
}
async function proposerRetour(admin: Admin) {
  const pol = autoriser(POLITIQUE, "proposition_retour");
  if (!pol.ok) return { raison: "politique:" + pol.raison };
  if (MODE_RETOUR === "inactif") return { inactif: true };
  const rs = await netlify(`/sites/${SITE_NETLIFY}`);
  if (!rs.ok) return { raison: "netlify_" + rs.status };
  const site = await rs.json();
  const courant = site && site.published_deploy;
  const deployeA = courant && (courant.published_at || courant.created_at);
  // Hors fenêtre : rien à lire, rien à décider (le cas de 99 % des passages).
  if (!courant || !deployeA || Date.now() - Date.parse(deployeA) > RETOUR.apresDeploiementMaxMs) return { raison: "hors_fenetre" };
  const servie = await releaseDe(SITE);
  const commit = servie && typeof servie.commit === "string" && /^[0-9a-f]{7,40}$/.test(servie.commit) ? servie.commit : null;
  if (!commit) return { raison: "version_inconnue" };
  const version = commit.slice(0, 8);
  const { data: mem } = await admin.from("analytics_events").select("properties,created_at").eq("event", EVT.propose)
    .eq("user_id", "systeme:pilotage").order("created_at", { ascending: false }).limit(1);
  const dernier = mem && mem[0] ? { version: (mem[0].properties || {}).version, le: mem[0].created_at } : null;
  // Familles d'échec comptées EN BASE, comptes anciens seulement (migration).
  const { data: familles, error } = await admin.rpc("pilotage_familles_erreurs", { p_version: version, p_depuis: new Date(Date.parse(deployeA)).toISOString() });
  if (error) { if (estObjetAbsent(error)) return { raison: "migration_absente" }; throw error; }
  const d = decideRetour({ actif: true, version, deployeA, familles: familles || [], dernier });
  if (!d.retour) return { raison: d.raison };
  // Clé HMAC : deux veilles concurrentes ne proposent pas deux fois, et aucun
  // client ne peut pré-occuper la clé d'une version.
  const id = await idGeste(`${EVT.propose}:${version}`, SECRET_GESTES);
  // Le texte de la famille est pour le PILOTE (rendu en texte) ; il ne sort
  // jamais vers GitHub ni dans la notification.
  const { error: ej } = await admin.from("analytics_events").insert({ id, user_id: "systeme:pilotage", event: EVT.propose,
    properties: { version, deployeA, empreinte: d.famille.empreinte, comptes: d.famille.comptes, n: d.famille.n, famille: String(d.cle).slice(0, 300) } });
  if (ej) return { raison: (ej as { code?: string }).code === "23505" ? "deja_proposee" : "journal_refuse" };
  let issue = false;
  if (JETON_GH) {
    await gh(`/repos/${DEPOT}/labels`, { method: "POST", body: JSON.stringify({ name: "humain", color: "B60205" }) }).catch(() => null);
    const ri = await gh(`/repos/${DEPOT}/issues`, { method: "POST", body: JSON.stringify({
      title: `${TITRE_PROPOSITION} version ${version}`, labels: ["humain"], body: corpsProposition({ version: commit, famille: d.famille, deployeA }),
    }) }).catch(() => null);
    issue = !!(ri && ri.ok);
    cacheGh = null;
  }
  const envoyes = await sonnerPilote(admin, "⏪ Une version casse", `La version ${version} provoque un échec nouveau chez ${d.famille.comptes} comptes. Pilotage › Capacité : « Remettre la version précédente ».`).catch(() => 0);
  if (!issue && !envoyes) {
    // Personne n'est prévenu : la marque s'efface, la veille suivante réessaie.
    try { await admin.from("analytics_events").delete().eq("id", id); } catch { /* */ }
    return { raison: "personne_prevenu" };
  }
  return { propose: true, issue, envoyes };
}
// La dernière proposition (24 h), pour que le pilote VOIE ce qu'il confirme.
// Derrière la porte d'authentification (etat) ; le texte est rendu en texte.
async function lireProposition(admin: Admin) {
  if (MODE_RETOUR === "inactif") return null;
  try {
    const { data } = await admin.from("analytics_events").select("properties,created_at").eq("event", EVT.propose)
      .eq("user_id", "systeme:pilotage").gte("created_at", ilYa(864e5)).order("created_at", { ascending: false }).limit(1);
    const x = data && data[0];
    if (!x) return null;
    const pr = (x.properties || {}) as Record<string, unknown>;
    return { le: x.created_at, version: commitCourt(String(pr.version || "")), comptes: Number(pr.comptes) || 0,
      empreinte: String(pr.empreinte || "").replace(/[^0-9a-f]/g, "").slice(0, 8), famille: String(pr.famille || "").slice(0, 300) };
  } catch { return null; }
}
// Le bouton du pilote : remettre la version de l'APERÇU, à tout moment, sans PC.
// Réservé à l'éditeur (porte d'authentification + plafond, comme tout geste).
const MESSAGES_RETOUR: Record<string, string> = {
  retour_recent: "Un retour arrière vient d'être fait : attends 10 min avant d'en refaire un (sinon deux versions partiraient).",
  retour_en_cours: "Un retour arrière est déjà en cours : attends 10 min avant d'en refaire un.",
  cible_changee: "La version en ligne a changé depuis l'aperçu : rouvre le geste pour voir la nouvelle cible.",
  restore_incertain: "Netlify n'a pas répondu : regarde dans une minute quelle version le site sert. Le bouton est fermé 10 min.",
};
async function retourManuel(admin: Admin, corps: Record<string, unknown>) {
  if (!JETON_NETLIFY) return json({ error: "Geste indisponible : le secret PILOTAGE_NETLIFY_TOKEN n'est pas posé sur la fonction." }, 501);
  const cible = String(corps.cible || "");
  if (!/^[0-9a-f]{24}$/.test(cible)) return json({ error: "Ouvre d'abord l'aperçu : la version à remettre doit être confirmée." }, 400);
  const g = await remettrePrecedent(admin, cible);
  if ("erreur" in g) return json({ error: MESSAGES_RETOUR[g.erreur] || "Retour arrière refusé : " + g.erreur }, 409);
  return json({ ok: true, message: g.confirme ? `Version précédente en ligne (${commitCourt(g.versionRemise)}).` : "Retour demandé : le site ne la sert pas encore, vérifie dans une minute." });
}
// ─── fin retour

// Activation (2026-10-06) : un nouveau compte a-t-il fait un GESTE SOCIAL dans
// ses 7 premiers jours ? Définition, exclusions et décision : `_shared/pilotage.js`
// (GESTES_ACTIVATION, compteMesurable, activation) — les mêmes que le digest.
async function lireActivation(admin: Admin) {
  const maintenant = Date.now();
  const depuis = maintenant - COHORTE_ACTIVATION_JOURS * 864e5;
  const comptes: { id: string; cree: string }[] = [];
  // L'entonnoir (2026-10-23) : comptes CRÉÉS sur la même fenêtre, confirmés ou
  // non (compteCree) — l'écart avec la cohorte est ce que la confirmation perd.
  // Les mêmes comptes, par leur NOM, sont la liste « Nouveaux comptes ».
  let crees = 0;
  const recents: { id: string; cree: string; confirme: boolean; voie: string }[] = [];
  // Le TOTAL des inscrits (2026-10-24, tuile de l'accueil) : la même boucle,
  // sans borne de date — aucune lecture des comptes en plus. Au-delà de 20 pages
  // (20 000 comptes), le total est une borne basse et il le DIT (`tronque`).
  let inscrits = 0, inscritsTronque = false;
  // La marche des utilisateurs (2026-11-04, croissanceInscrits) : les mêmes comptes, par date d'arrivée.
  const arrivees: string[] = [];
  const nomsCompte = new Map<string, string | null>();
  for (let page = 1; page <= 20; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw error;
    const lot = (data && data.users) || [];
    for (const u of lot) {
      // compteMesurable ⊂ compteCree : un compte hors entonnoir n'est jamais mesuré.
      if (!compteCree(u, EXTRA)) continue;
      inscrits++;
      arrivees.push(u.created_at);
      if (dateUtc(u.created_at) < depuis) continue;
      crees++;
      nomsCompte.set(String(u.id), nomDuCompte(u));
      recents.push({ id: u.id, cree: u.created_at, confirme: !!(u.email_confirmed_at || u.confirmed_at), voie: String((u.app_metadata && u.app_metadata.provider) || "") });
      if (compteMesurable(u, EXTRA)) comptes.push({ id: u.id, cree: u.created_at });
    }
    if (lot.length < 1000) break;
    if (page === 20) inscritsTronque = true;
  }
  // ⚠️ À L'ÉCHELLE (2026-10-11) : `.in(uid, ids)` met chaque identifiant dans
  // l'URL — au-delà de ~200 comptes la requête dépasse la taille admise et
  // échoue ; et chaque lecture rend 1 000 lignes au plus (max-rows). Les
  // comptes partent donc par paquets de 100, et au-delà de 1 500 comptes dans
  // la cohorte le téléphone en mesure un ÉCHANTILLON régulier (un sur k, par
  // date de création) et le dit. Le digest du matin, lui, reste exact (SQL).
  const ECHANTILLON_MAX = 1500, PAQUET = 100;
  const sur = comptes.length;
  let pris = comptes;
  if (sur > ECHANTILLON_MAX) {
    const tries = [...comptes].sort((x, y) => dateUtc(x.cree) - dateUtc(y.cree));
    const pas = sur / ECHANTILLON_MAX;
    pris = Array.from({ length: ECHANTILLON_MAX }, (_, i) => tries[Math.floor(i * pas)]);
  }
  const ids = pris.map((c) => c.id);
  const gestes: { uid: string; le: string; geste: string }[] = [];
  let partiel = false;
  for (let i = 0; i < ids.length; i += PAQUET) {
    const paquet = ids.slice(i, i + PAQUET);
    const lots = await Promise.all(GESTES_ACTIVATION.map(async (g) => {
      const { data, error } = await admin.from(g.table).select(`${g.uid},created_at`).in(g.uid, paquet).order("created_at", { ascending: true }).limit(MAX_LIGNES_POSTGREST);
      if (error) throw error;
      if ((data || []).length >= MAX_LIGNES_POSTGREST) partiel = true;
      return ((data || []) as Record<string, unknown>[]).map((r) => ({ uid: String(r[g.uid]), le: String(r.created_at), geste: g.table }));
    }));
    for (const l of lots) gestes.push(...l);
  }
  // Les noms des derniers comptes créés (30 au plus, donc 30 identifiants dans
  // l'URL) : `username`, ou le nom de `demasquer` — jamais l'e-mail. Lecture ratée : la liste
  // part sans les noms et le DIT (`nomLu: false`), elle n'emporte pas le reste.
  const derniers = [...recents].sort((x, y) => dateUtc(y.cree) - dateUtc(x.cree)).slice(0, COMPTES_RECENTS_MAX);
  let profils: { id: string; username: string | null }[] = [], nomsLus = true;
  if (derniers.length) {
    const { data: pr, error: ep } = await admin.from("profiles").select("id,username").in("id", derniers.map((c) => c.id));
    if (ep) nomsLus = false; else profils = (pr || []) as { id: string; username: string | null }[];
  }
  profils = await demasquer(admin, profils, nomsCompte);
  const nouveaux = comptesRecents(derniers, profils, { nomsLus, avecGeste: new Set(gestes.map((g) => g.uid)), mesures: new Set(pris.map((c) => String(c.id))) });
  return { ...activation(pris, gestes, maintenant), echantillon: sur > ECHANTILLON_MAX ? { sur, pris: pris.length } : null, partiel, crees, nouveaux,
    // Tronquée, la liste ne dirait plus la vérité sur le passé : pas de courbe, plutôt qu'une fausse.
    inscrits: { total: inscrits, tronque: inscritsTronque, ...(inscritsTronque ? {} : croissanceInscrits(arrivees, maintenant)) } };
}

// ─── Le nom d'un membre masqué (2026-12-19, demasquerProfils) ───────────────
// Les quatre listes du pilotage passent par ici. Les pseudos archivés ne sont
// lus que pour les masqués dont le compte ne porte aucun nom ; une lecture ratée
// laisse le libellé, elle n'emporte pas la liste.
const nomsDesComptes = (comptes: Record<string, unknown>[]) => new Map<string, string | null>(comptes.map((c) => [String(c.id), nomDuCompte(c)]));
async function demasquer<T extends { id?: unknown; username?: unknown }>(admin: Admin, profils: T[], nomsCompte: Map<string, string | null>): Promise<T[]> {
  const restants = profils.filter((p) => p.username === NOM_MASQUE && !nomsCompte.get(String(p.id))).map((p) => String(p.id));
  const pseudos = new Map<string, string>();
  if (restants.length) {
    const { data, error } = await admin.from("pseudos_masques").select("id,username").in("id", restants);
    if (error) console.warn("pilotage : pseudos archivés illisibles " + String(error.message || error).slice(0, 120));
    for (const l of data || []) pseudos.set(String(l.id), String(l.username || ""));
  }
  return demasquerProfils(profils, nomsCompte, pseudos) as T[];
}

// ─── Tous les inscrits, par leur NOM (2026-10-24) ───────────────────────────
// Le toucher sur « inscrits au total » : une page de 100, les plus récents
// d'abord (pageInscrits), le nom choisi dans l'app ou celui de `demasquer`
// (comptesRecents : jamais l'e-mail). Lue À LA DEMANDE,
// jamais à chaque relecture de l'état. Au-delà de 50 000 comptes, la liste
// est tronquée et le dit.
const INSCRITS_PAGES_COMPTES_MAX = 50;
async function listerInscrits(admin: Admin, corps: Record<string, unknown>) {
  try {
    const tous: { id: string; cree: string; confirme: boolean; voie: string }[] = [];
    const nomsCompte = new Map<string, string | null>();
    let tronque = false;
    for (let p = 1; p <= INSCRITS_PAGES_COMPTES_MAX; p++) {
      const { data, error } = await admin.auth.admin.listUsers({ page: p, perPage: 1000 });
      if (error) throw error;
      const lot = (data && data.users) || [];
      for (const u of lot) {
        nomsCompte.set(String(u.id), nomDuCompte(u));
        if (compteCree(u, EXTRA)) tous.push({ id: u.id, cree: u.created_at, confirme: !!(u.email_confirmed_at || u.confirmed_at), voie: String((u.app_metadata && u.app_metadata.provider) || "") });
      }
      if (lot.length < 1000) break;
      if (p === INSCRITS_PAGES_COMPTES_MAX) tronque = true;
    }
    const tranche = pageInscrits(tous, Number(corps.page) || 1, INSCRITS_PAR_PAGE);
    let profils: { id: string; username: string | null }[] = [], nomsLus = true;
    if (tranche.ids.length) {
      const { data: pr, error: ep } = await admin.from("profiles").select("id,username").in("id", tranche.ids);
      if (ep) nomsLus = false; else profils = (pr || []) as { id: string; username: string | null }[];
    }
    profils = await demasquer(admin, profils, nomsCompte);
    return json({ total: tranche.total, tronque, page: tranche.page, pages: tranche.pages, parPage: tranche.parPage,
      comptes: comptesRecents(tranche.comptes, profils, { nomsLus, max: tranche.parPage }) });
  } catch (err) {
    return json({ error: "Comptes illisibles : " + String((err as { message?: string })?.message || err).slice(0, 120) }, 502);
  }
}

// ─── Les connectés du jour (2026-11-26) ─────────────────────────────────────
// Le nombre à côté des utilisateurs : les comptes venus depuis minuit, heure de
// Paris (debutJourParis), remis à zéro chaque nuit. Règle et exclusions :
// `connectesDuJour` (_shared). Seuls les passages d'ouverture et de présence
// (`session/start`, `lifecycle/visible`, `lifecycle/heartbeat`) sont lus, et
// seulement `auth_uid`. Le battement (une fois par minute à l'écran) est
// indispensable : à une ouverture à froid, `session/start` part souvent AVANT que
// la session soit restaurée, donc sans identité (contre-revue de la PR #1112).
// Au-delà de CONNECTES_LIGNES_PAGES pages de 1 000, le
// nombre est une borne basse et le DIT (`tronque`).
const CONNECTES_LIGNES_PAGES = 20;
// Tours de recherche du compte des appareils restés « sans compte » (100 appareils par tour).
const OUVERTURES_TOURS_COMPTE = 10;
async function lireConnectesJour(admin: Admin) {
  const depuis = debutJourParis(Date.now());
  const depuisIso = new Date(depuis).toISOString();
  const vus: { auth_uid: string; received_at: string }[] = [];
  let tronque = false;
  for (let p = 0; p < CONNECTES_LIGNES_PAGES; p++) {
    const { data, error } = await admin.from("telemetry_events").select("auth_uid,received_at")
      .eq("env", "production").gte("received_at", depuisIso).not("auth_uid", "is", null).is("meta->>trafic", null)
      // session/start, lifecycle/visible ou lifecycle/heartbeat (les autres croisements n'existent pas).
      .in("type", ["session", "lifecycle"]).in("action", ["start", "visible", "heartbeat"])
      .order("received_at", { ascending: false }).range(p * MAX_LIGNES_POSTGREST, (p + 1) * MAX_LIGNES_POSTGREST - 1);
    if (error) throw error;
    const lot = (data || []) as { auth_uid: string; received_at: string }[];
    vus.push(...lot);
    if (lot.length < MAX_LIGNES_POSTGREST) break;
    if (p === CONNECTES_LIGNES_PAGES - 1) tronque = true;
  }
  const comptes: Record<string, unknown>[] = [];
  for (let page = 1; page <= INSCRITS_PAGES_COMPTES_MAX; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw error;
    const lot = (data && data.users) || [];
    comptes.push(...(lot as unknown as Record<string, unknown>[]));
    if (lot.length < 1000) break;
    if (page === INSCRITS_PAGES_COMPTES_MAX) tronque = true;
  }
  const liste = connectesDuJour(comptes, vus, depuis, EXTRA);
  return { total: liste.length, tronque, depuis: depuisIso, liste, nomsCompte: nomsDesComptes(comptes) };
}
// Le toucher sur le nombre : les connectés du jour par leur NOM, le dernier venu
// d'abord, 100 par page, lus À LA DEMANDE.
async function listerConnectes(admin: Admin, corps: Record<string, unknown>) {
  try {
    const { tronque, depuis, liste, nomsCompte } = await lireConnectesJour(admin);
    const tranche = pageInscrits(liste, Number(corps.page) || 1, CONNECTES_PAR_PAGE, "vu");
    let profils: { id: string; username: string | null }[] = [], nomsLus = true;
    if (tranche.ids.length) {
      const { data: pr, error: ep } = await admin.from("profiles").select("id,username").in("id", tranche.ids);
      if (ep) nomsLus = false; else profils = (pr || []) as { id: string; username: string | null }[];
    }
    return json({ total: tranche.total, tronque, depuis, page: tranche.page, pages: tranche.pages, parPage: tranche.parPage,
      comptes: nommerConnectes(tranche.comptes, await demasquer(admin, profils, nomsCompte), { nomsLus }) });
  } catch (err) {
    return json({ error: "Connexions illisibles : " + String((err as { message?: string })?.message || err).slice(0, 120) }, 502);
  }
}

// ─── Les ouvertures du jour (2026-11-27) ────────────────────────────────────
// Le 3ᵉ nombre : les APPAREILS du public qui ont ouvert l'app depuis minuit,
// heure de Paris, avec ou sans compte. Règle : `ouverturesDuJour` (_shared).
// Les lignes marquées hors public sont LUES (pour écarter tout l'appareil), pas
// filtrées en base. Même borne que les connectés : au-delà, « + ».
const ID_APPAREIL = /^[A-Za-z0-9_-]{1,64}$/;
async function lireOuverturesJour(admin: Admin, avecProfils = false) {
  const depuis = debutJourParis(Date.now());
  const depuisIso = new Date(depuis).toISOString();
  const lignes: Record<string, unknown>[] = [];
  let tronque = false;
  for (let p = 0; p < CONNECTES_LIGNES_PAGES; p++) {
    const { data, error } = await admin.from("telemetry_events")
      .select("device_id,auth_uid,received_at,type,action,platform,connection,trafic:meta->>trafic,src:meta->>src,lieu:meta->>lieu,region:meta->>region,pays:meta->>pays")
      .eq("env", "production").gte("received_at", depuisIso).not("device_id", "is", null)
      .in("type", ["session", "lifecycle", "context"]).in("action", ["start", "visible", "heartbeat", "lieu"])
      .order("received_at", { ascending: false }).range(p * MAX_LIGNES_POSTGREST, (p + 1) * MAX_LIGNES_POSTGREST - 1);
    if (error) throw error;
    const lot = (data || []) as Record<string, unknown>[];
    lignes.push(...lot);
    if (lot.length < MAX_LIGNES_POSTGREST) break;
    if (p === CONNECTES_LIGNES_PAGES - 1) tronque = true;
  }
  // ⚠️ LE COMPTE D'UN APPAREIL SE LIT SUR TOUS SES ÉVÉNEMENTS (2026-12-01). À la
  // réouverture d'une PWA dont le jeton a expiré, le PREMIER lot de télémétrie
  // (session/start, heartbeat, hidden) part avant le rafraîchissement de la
  // session, donc sans `auth_uid` ; les suivants (api, perf, action) le portent.
  // Lire seulement les lignes d'ouverture classait un membre connecté en « Sans
  // compte » (mesuré : Marc R, iPhone, 12 h 21). On cherche donc, pour les seuls
  // appareils restés sans compte, une ligne du jour qui en porte un. Chaque tour
  // retire les appareils trouvés : un appareil très actif ne cache pas les autres.
  // `device_id` est écrit par le client, sans contrainte en base : seul le format
  // émis par telemetry.js (`dev_…`) repart dans un filtre `.in()` — une valeur
  // forgée (guillemet, virgule, 50 Ko) ferait échouer toute la liste (contre-revue 2026-12-01).
  const sansCompte = new Set(lignes.map((l) => String(l.device_id)).filter((id) => ID_APPAREIL.test(id)));
  for (const l of lignes) if (l.auth_uid) sansCompte.delete(String(l.device_id));
  for (let tour = 0; tour < OUVERTURES_TOURS_COMPTE && sansCompte.size; tour++) {
    const cherches = [...sansCompte].slice(0, 100);
    const { data, error } = await admin.from("telemetry_events")
      .select("device_id,auth_uid,received_at")
      .eq("env", "production").gte("received_at", depuisIso).in("device_id", cherches).not("auth_uid", "is", null)
      .order("received_at", { ascending: false }).limit(MAX_LIGNES_POSTGREST);
    if (error) throw error;
    const lot = (data || []) as Record<string, unknown>[];
    const trouves = new Set<string>();
    for (const l of lot) {
      const id = String(l.device_id);
      if (trouves.has(id)) continue;
      trouves.add(id);
      // Une ligne d'IDENTITÉ seulement : ni ouverture, ni lieu, ni source ; sa date reste celle d'une vraie présence.
      lignes.push({ device_id: l.device_id, auth_uid: l.auth_uid, received_at: l.received_at, type: "identite", action: null });
    }
    // Les appareils cherchés sans réponse n'ont aucun compte aujourd'hui : on ne les recherche pas.
    if (lot.length < MAX_LIGNES_POSTGREST) for (const id of cherches) sansCompte.delete(id);
    for (const id of trouves) sansCompte.delete(id);
    // Un lot vide a retiré ses 100 appareils : on passe aux suivants. On ne s'arrête
    // que sur un lot PLEIN sans aucun appareil trouvé (aucun progrès possible).
    if (lot.length >= MAX_LIGNES_POSTGREST && !trouves.size) break;
  }
  // Les comptes d'auth ne servent qu'à écarter tests et éditeur : lus seulement si un appareil en porte un.
  const comptes: Record<string, unknown>[] = [];
  if (lignes.some((l) => l.auth_uid)) {
    for (let page = 1; page <= INSCRITS_PAGES_COMPTES_MAX; page++) {
      const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
      if (error) throw error;
      const lot = (data && data.users) || [];
      comptes.push(...(lot as unknown as Record<string, unknown>[]));
      if (lot.length < 1000) break;
      if (page === INSCRITS_PAGES_COMPTES_MAX) tronque = true;
    }
  }
  const liste = ouverturesDuJour(lignes, depuis, comptes, EXTRA);
  const comptesParId = avecProfils ? new Map(comptes.map((c) => [String(c.id), { created_at: c.created_at }])) : null;
  return { resume: resumerOuvertures(liste), tronque, depuis: depuisIso, liste, comptesParId, nomsCompte: nomsDesComptes(comptes) };
}

// Seulement à l'ouverture de la liste et pour la page demandée. Instant figé et
// ordre stable (la réception est souvent identique pour tout un lot).
async function lireDetailsOuvertures(admin: Admin, ids: string[], depuis: string) {
  const details = new Map();
  const appareils = ids.filter((id) => ID_APPAREIL.test(id));
  if (!appareils.length) return details;
  const jusqua = new Date();
  const parAppareil = new Map<string, Record<string, unknown>[]>();
  let partiel = false;
  const maxPages = 3;
  for (let p = 0; p < maxPages; p++) {
    const { data, error } = await admin.from("telemetry_events")
      .select("device_id,session_id,received_at,client_ts,type,action,screen,browser,connection,mode:meta->>mode")
      .eq("env", "production").gte("received_at", depuis).lte("received_at", jusqua.toISOString())
      .in("device_id", appareils).in("type", ["session", "lifecycle", "nav", "click", "error"])
      .order("received_at", { ascending: false }).order("id", { ascending: false })
      .range(p * MAX_LIGNES_POSTGREST, (p + 1) * MAX_LIGNES_POSTGREST - 1);
    if (error) { partiel = true; break; }
    for (const r of data || []) {
      const id = String(r.device_id);
      if (!parAppareil.has(id)) parAppareil.set(id, []);
      parAppareil.get(id)!.push(r);
    }
    if ((data || []).length < MAX_LIGNES_POSTGREST) break;
    if (p === maxPages - 1) partiel = true;
  }
  for (const [id, lignes] of parAppareil) details.set(id, resumerDetailOuverture(lignes, partiel, Date.parse(depuis), jusqua.getTime()));
  return details;
}
// Le toucher sur le 3ᵉ nombre : qui a ouvert l'app aujourd'hui, le dernier venu
// d'abord, le NOM du compte quand il y en a un, sinon « sans compte ».
async function listerOuvertures(admin: Admin, corps: Record<string, unknown>) {
  try {
    const { resume, tronque, depuis, liste, comptesParId, nomsCompte } = await lireOuverturesJour(admin, true);
    const tranche = pageInscrits(liste, Number(corps.page) || 1, CONNECTES_PAR_PAGE, "vu");
    const uids = [...new Set(tranche.comptes.map((a) => a.uid).filter(Boolean))];
    const details = await lireDetailsOuvertures(admin, tranche.ids, depuis).catch(() => new Map());
    let profils: Record<string, unknown>[] = [], nomsLus = true, profilsLus = true;
    if (uids.length) {
      const { data, error } = await admin.from("profiles").select("id,username,is_private,passions").in("id", uids);
      if (!error) profils = data || [];
      else {
        profilsLus = false;
        const noms = await admin.from("profiles").select("id,username").in("id", uids);
        if (noms.error) nomsLus = false; else profils = noms.data || [];
      }
    }
    return json({ ...resume, tronque, depuis, page: tranche.page, pages: tranche.pages, parPage: tranche.parPage,
      appareils: nommerOuvertures(tranche.comptes, await demasquer(admin, profils, nomsCompte), { nomsLus, details, comptesParId: profilsLus ? comptesParId : null }) });
  } catch (err) {
    return json({ error: "Ouvertures illisibles : " + String((err as { message?: string })?.message || err).slice(0, 120) }, 502);
  }
}

async function lireSignalements(admin: Admin) {
  const { data, error } = await admin.from("reports").select("id,target_type,target_id,reason,created_at").or("status.is.null,status.eq.open").order("created_at", { ascending: false }).limit(20);
  if (error) throw error;
  // L'agent de modération (2026-12-23) : ses masques, ses remontées et son avis sur ce qui est
  // signalé, en UNE lecture. Migration pas encore appliquée : l'ancien chemin (pré-tri, publications).
  // ⚠️ Sa lecture en PANNE ne doit pas éteindre celle des signalements (la veille la lit toutes les
  // 5 minutes) : l'ancien chemin sert, et l'écran DIT que l'agent est illisible.
  let mod: Awaited<ReturnType<typeof lireModeration>> = null, illisible = false;
  try { mod = await lireModeration(admin); } catch (e) {
    illisible = true;
    console.warn("pilotage : agent de modération illisible " + String((e as { code?: string })?.code || ""));
  }
  // Les contenus masqués se décident en UNE fois : leurs signalements ne sont pas listés un par un.
  const masques = mod ? mod.masques : (await lireMasques(admin)).map((m) => ({ ...m, type: "post", source: "signalements", motif: null, conteste: false, detresse: false }));
  const cibles = new Set(masques.map((m) => m.type + "|" + m.id));
  const liste = (data || []).filter((r) => !cibles.has(String(r.target_type) + "|" + String(r.target_id)))
    .map((r) => ({ id: String(r.id), type: String(r.target_type || "autre").slice(0, 40), motif: String(r.reason || "").slice(0, 200), le: r.created_at,
      avis: (mod && mod.avis[String(r.target_type) + "|" + String(r.target_id)]) || null }));
  // Une remontée de l'agent garde TOUJOURS sa carte, même quand le signalement du même contenu en a une : c'est
  // elle qui porte le texte et « Masquer » (`aFaire` y renvoie depuis la carte du signalement).
  const aVoir = mod ? mod.aVoir : [];
  return { ouverts: liste.length, liste, masques, contestes: masques.filter((m) => m.conteste).length,
    // Masqué ET son auteur semble aller très mal : le voyant le compte (un masque « pour info » ne l'allume pas).
    detressesMasquees: masques.filter((m) => m.detresse === true).length,
    aVoir, aVoirTotal: mod ? mod.aVoirTotal : 0, masquesTotal: mod ? Math.max(mod.masquesTotal, masques.length) : masques.length,
    agent: mod ? { ...mod.agent, actif: mod.actif, mode: mod.mode, enFile: mod.enFile, compteurs: mod.compteurs }
      : illisible ? { etat: "illisible", couleur: "orange", titre: "Illisible", texte: "L'état de l'agent de modération ne se lit pas en base. Les signalements et le masquage après 3 signalements s'affichent comme avant." } : null };
}

// Ce que rend `moderation_etat()` (migration_moderation_agent_2026-12-23), normalisé par le module de
// l'agent. `null` = la migration n'est pas appliquée : rien de l'agent n'est montré, l'ancien chemin sert.
async function lireModeration(admin: Admin) {
  const { data, error } = await admin.rpc("moderation_etat", {});
  if (error) { if (estObjetAbsent(error)) return null; throw error; }
  return lireEtatModeration(data, !!Deno.env.get("ANTHROPIC_API_KEY"));
}

// Pré-tri (migration_moderation_pretri_2026-11-01) : table absente = rien de masqué.
// L'extrait est écrit par l'auteur : la page le rend en TEXTE.
async function lireMasques(admin: Admin) {
  const { data, error } = await admin.from("contenus_masques").select("target_id,signaleurs,masque_le")
    .eq("target_type", "post").is("decision", null).order("masque_le", { ascending: false }).limit(20);
  if (error) { if (estObjetAbsent(error)) return []; throw error; }
  const ids = (data || []).map((m) => String(m.target_id));
  const extraits = new Map<string, string>();
  if (ids.length) {
    const { data: posts } = await admin.from("posts").select("id,content").in("id", ids);
    for (const p of posts || []) extraits.set(String(p.id), String(p.content || "").slice(0, 160));
  }
  return (data || []).map((m) => ({ id: String(m.target_id), signaleurs: Number(m.signaleurs) || 0, le: m.masque_le, extrait: extraits.get(String(m.target_id)) || "" }));
}

// La décision du pilote : « retablir » remet le contenu dans le fil (la machine ne le
// remasquera plus), « garder » le laisse masqué. Jamais de suppression. Les signalements
// de la cible suivent la décision. `moderation_trancher` fait tout en UNE transaction, pour
// une publication comme pour un commentaire ; sans elle (migration pas encore appliquée),
// l'ancien chemin, publications seulement.
async function deciderMasquage(admin: Admin, id: string, decision: string, type = "post") {
  if (!id || id.length > 120 || !["retablir", "garder"].includes(decision) || !(TYPES_MODERATION as readonly string[]).includes(type)) return json({ error: "Décision inconnue." }, 400);
  const quoi = type === "comment" ? ["Commentaire rétabli.", "Commentaire laissé masqué."] : type === "reply" ? ["Réponse rétablie.", "Réponse laissée masquée."] : ["Publication rétablie.", "Publication laissée masquée."];
  const tranche = await admin.rpc("moderation_trancher", { p_type: type, p_id: id, p_decision: decision });
  if (!tranche.error) {
    if (!tranche.data || (tranche.data as { ok?: boolean }).ok !== true) return json({ error: "Déjà décidé, ou rien de masqué." }, 409);
    return json({ ok: true, message: quoi[decision === "retablir" ? 0 : 1] });
  }
  if (!estObjetAbsent(tranche.error)) return json({ error: "Écriture refusée : " + String(tranche.error.message || tranche.error).slice(0, 120) }, 502);
  if (type !== "post") return json({ error: "Le masquage des commentaires et des réponses arrive avec la migration de l'agent de modération." }, 400);
  const { data, error } = await admin.from("contenus_masques").update({ decision: decision === "retablir" ? "retabli" : "garde", decide_le: new Date().toISOString() })
    .eq("target_type", "post").eq("target_id", id).is("decision", null).select("target_id");
  if (error) return json({ error: "Écriture refusée : " + String(error.message || error).slice(0, 120) }, 502);
  if (!data || !data.length) return json({ error: "Déjà décidé, ou rien de masqué." }, 409);
  const { error: e2 } = await admin.from("reports").update({ status: decision === "retablir" ? "dismissed" : "handled", handled_at: new Date().toISOString() })
    .eq("target_type", "post").eq("target_id", id).or("status.is.null,status.eq.open");
  return json({ ok: true, message: (decision === "retablir" ? "Publication rétablie." : "Publication laissée masquée.")
    + (e2 ? " Signalements non classés : " + String(e2.message || e2).slice(0, 80) : "") });
}

// ─── L'agent de modération (2026-12-23, _shared/moderation-agent.js) ─────────
// Le passage : étalonner si besoin, prendre un lot dans la file, juger, conclure. La politique
// est consultée AVANT (`autoriser`) : en observation, en pause de politique ou invalide, l'agent
// lit encore et remonte, il ne masque plus. Plafonné comme la veille : l'appeler en boucle ne
// fait rien de plus. Le bilan ne porte que des nombres — jamais un texte, jamais un identifiant.
async function moderation(admin: Admin) {
  const plafond = await verifierPlafondEnBase(admin, "systeme:moderation", "moderation", { parMinute: 2, parHeure: 70 });
  if (!plafond.ok) return json({ ok: true, ignore: "trop tôt" });
  const bilan = await passageModeration({
    rpc: (nom: string, args: Record<string, unknown>) => admin.rpc(nom, args),
    // Le modèle est joint par le `fetch` nu : la file du projet (`fetchProjet`) est celle de la base.
    fetch: (u: string, init?: RequestInit) => fetch(u, init),
    cle: Deno.env.get("ANTHROPIC_API_KEY") || "",
    jeton: () => crypto.randomUUID().replace(/-/g, ""),
    autorise: autoriser(POLITIQUE, RUNBOOK_MODERATION),
  });
  // Le pilote sait ce que l'agent a fait SEUL, et ce qui ne peut pas attendre l'ouverture de l'écran.
  // Une sonnerie par GENRE et par période, comptée en base (`moderation_sonner`) : dix détresses
  // feintes d'affilée ne font pas sonner dix fois son téléphone. Sans cette fonction en base, pas de sonnerie.
  // ⚠️ Une sonnerie REFUSÉE (une autre du même genre venait de partir) n'est pas perdue : la base la
  // garde en attente, et elle part au premier passage après la période — sinon une fausse détresse
  // suffisait à rendre muette la vraie, arrivée cinq minutes après. C'est pourquoi « détresse » et
  // « masqués » sont demandés à CHAQUE passage, `neuf` disant s'il y a du nouveau. « Plafond » et
  // « panne » décrivent un état : ils ne sonnent que tant qu'il dure, jamais en différé.
  const sonner = async (genre: "detresse" | "masques" | "plafond" | "panne", neuf: boolean, titre: string, texte: string) => {
    try {
      const { data, error } = await admin.rpc("moderation_sonner", { p_genre: genre, p_minutes: (SONNERIES_MODERATION as Record<string, number>)[genre], p_neuf: neuf });
      if (!error && data === true) await sonnerPilote(admin, titre, texte);
    } catch { /* la sonnerie n'est pas le geste : l'écran le dira */ }
  };
  // Un passage qui n'a pas pu lire la base ne sait rien : il ne sonne pas.
  if (bilan.etat !== "base_illisible") {
    await sonner("detresse", bilan.detresse > 0, "⚠️ Quelqu'un semble aller très mal", "L'agent de modération a lu un message inquiétant. Ouvre le pilotage : il t'attend en haut de la liste.");
    await sonner("masques", bilan.masques > 0, bilan.masques > 0 ? "🛡️ Modération : " + bilan.masques + " contenu" + (bilan.masques > 1 ? "s masqués" : " masqué") : "🛡️ Modération : des contenus ont été masqués",
      "L'agent l'a fait seul. Rien n'est supprimé : tu peux rétablir d'un toucher dans le pilotage.");
  }
  if (bilan.plafond_masques > 0) await sonner("plafond", true, "🛡️ Modération : plafond de masquages atteint", "L'agent a trouvé d'autres contenus graves mais ne masque plus seul pour l'instant : ils t'attendent dans le pilotage.");
  else if (bilan.etat === "plafond_jour") await sonner("plafond", true, "🛡️ Modération : plafond du jour atteint", "L'agent a lu son maximum de textes en 24 h : ce qui se publie maintenant attend. Regarde si un compte publie en rafale.");
  if (bilan.etat === "modele_injoignable" && Number(bilan.panne_min) >= PANNE_SONNE_APRES_MIN) await sonner("panne", true, "🛡️ L'agent de modération ne lit plus", "Le modèle ne répond pas (clé, crédit ou panne). Ce qui se publie attend dans sa file ; les signalements continuent d'arriver.");
  return json({ ok: true, bilan });
}

// La réponse du pilote à une remontée de l'agent : « masquer » ou « rien ».
async function avisModeration(admin: Admin, examen: number, avis: string) {
  if (!Number.isInteger(examen) || examen < 1 || !["masquer", "rien"].includes(avis)) return json({ error: "Avis inconnu." }, 400);
  const { data, error } = await admin.rpc("moderation_avis", { p_examen: examen, p_avis: avis });
  if (error) return json({ error: "Écriture refusée : " + String(error.message || error).slice(0, 120) }, 502);
  if (!data || (data as { ok?: boolean }).ok !== true) return json({ error: "Déjà répondu, ou introuvable." }, 409);
  return json({ ok: true, message: avis === "masquer" ? ((data as { masque?: boolean }).masque ? "Masqué. L'auteur est prévenu." : "Noté : il était déjà masqué ou supprimé.") : "Noté : rien à signaler." });
}

// LE PILOTE LIT EN ENTIER CE SUR QUOI IL DÉCIDE (`moderation_lire`) : le texte, les textes joints et le contexte
// d'une cible qui fait l'objet d'un dossier de modération — une carte n'en montre qu'un extrait, et un contenu
// masqué n'est plus visible que de son auteur. Lecture seule ; rendue en MORCEAUX à libellé fermé, que la page
// écrit en TEXTE. Rien n'est journalisé ici : ni le texte, ni l'identifiant.
async function lireContenuModeration(admin: Admin, type: string, id: string) {
  if (!(TYPES_MODERATION as readonly string[]).includes(type) || !id || id.length > 120) return json({ error: "Contenu inconnu." }, 400);
  const { data, error } = await admin.rpc("moderation_lire", { p_type: type, p_id: id });
  if (error) return json({ error: estObjetAbsent(error) ? "La lecture entière arrive avec la migration de l'agent de modération." : "Lecture refusée : " + String(error.message || error).slice(0, 120) }, estObjetAbsent(error) ? 501 : 502);
  const lecture = lectureEntiereModeration(data);
  if (!lecture) return json({ error: (data as { raison?: string } | null)?.raison === "disparu" ? "Ce contenu n'existe plus." : "Ce contenu n'a pas de dossier de modération." }, 404);
  return json({ ok: true, lecture: lectureComplete(lecture) });
}

// L'interrupteur de l'agent, et son mode (« applique » : il masque ; « observation » : il lit et remonte).
async function reglerModeration(admin: Admin, corps: Record<string, unknown>) {
  const actif = typeof corps.actif === "boolean" ? corps.actif : null;
  const mode = corps.mode === "applique" || corps.mode === "observation" ? corps.mode : null;
  // « Réessayer » : le banc d'essai est rejoué au passage suivant (clé corrigée, crédit rechargé).
  const reetalonner = corps.reetalonner === true;
  if (actif === null && mode === null && !reetalonner) return json({ error: "Réglage inconnu." }, 400);
  const { data, error } = await admin.rpc("moderation_regler", { p_actif: actif, p_mode: mode, p_reetalonner: reetalonner });
  if (error) return json({ error: estObjetAbsent(error) ? "L'agent de modération n'est pas encore installé (migration)." : "Écriture refusée : " + String(error.message || error).slice(0, 120) }, estObjetAbsent(error) ? 501 : 502);
  const r = (data || {}) as { actif?: boolean; mode?: string };
  return json({ ok: true, message: reetalonner && actif === null && mode === null ? "Noté : l'agent repasse son banc d'essai à son prochain passage (dans les deux minutes s'il a des textes à lire, sinon à la demi-heure)."
    : r.actif !== true ? "Agent de modération en pause." : r.mode === "observation" ? "Agent en observation : il lit et te remonte, sans masquer." : "Agent de modération en service." });
}

// Croissance (2026-11-01, _shared/croissance.js) : une lecture agrégée.
const MIGRATION_CROISSANCE = "migrations/migration_croissance_2026-11-01.sql";
// Les seuils d'usage du lancement (2026-11-12, seuilsLancement, ADR-013) : par
// ville, ce qui décide d'ouvrir une offre — jamais un nombre d'inscrits. Lecture
// seule. Chaque lecture est bornée et le DIT (`partiel`) : un nombre tronqué est
// un minimum, jamais présenté comme exact.
const SEUILS_FENETRE_JOURS = 60, SEUILS_PAGES_MAX = 20, SEUILS_PAQUET = 100;
async function lireSeuils(admin: Admin) {
  const maintenant = Date.now();
  let partiel = false;
  // Les comptes comptés : les mêmes exclusions que l'activation (tests e2e, éditeur, supprimés).
  const mesurables = new Set<string>();
  for (let page = 1; page <= SEUILS_PAGES_MAX; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw error;
    const lot = (data && data.users) || [];
    for (const u of lot) if (compteCree(u, EXTRA)) mesurables.add(String(u.id));
    if (lot.length < 1000) break;
    if (page === SEUILS_PAGES_MAX) partiel = true;
  }
  // Une ligne par compte et par jour actif : paginée, max-rows rend 1 000 lignes au plus.
  const jour7 = new Date(maintenant - 6 * 864e5).toISOString().slice(0, 10);
  const actifs: { uid: string }[] = [];
  for (let page = 0; page < SEUILS_PAGES_MAX; page++) {
    const { data, error } = await admin.from("activite_jour").select("uid").gte("jour", jour7)
      .order("jour", { ascending: true }).order("uid", { ascending: true })
      .range(page * MAX_LIGNES_POSTGREST, (page + 1) * MAX_LIGNES_POSTGREST - 1);
    if (error) { if (estObjetAbsent(error)) return { absente: true }; throw error; }
    const lot = (data || []) as { uid: string }[];
    actifs.push(...lot);
    if (lot.length < MAX_LIGNES_POSTGREST) break;
    if (page === SEUILS_PAGES_MAX - 1) partiel = true;
  }
  // Les rencontres de la fenêtre : 60 jours en arrière, 60 en avant (colonnes `timestamp` en UTC).
  const iso = (t: number) => new Date(t).toISOString().slice(0, 19);
  const { data: rs, error: er } = await admin.from("events").select("id,city,date_at,end_at,status,author_id,organizer_id")
    .gte("date_at", iso(maintenant - SEUILS_FENETRE_JOURS * 864e5)).lte("date_at", iso(maintenant + SEUILS_FENETRE_JOURS * 864e5))
    .order("date_at", { ascending: false }).limit(MAX_LIGNES_POSTGREST);
  if (er) throw er;
  const rencontres = (rs || []) as Record<string, unknown>[];
  if (rencontres.length >= MAX_LIGNES_POSTGREST) partiel = true;
  // Les participations des rencontres déjà commencées, par paquets d'identifiants (taille de l'URL).
  const passees = rencontres.filter((r) => dateUtc(r.date_at as string) < maintenant).map((r) => String(r.id));
  const participations: Record<string, unknown>[] = [];
  for (let i = 0; i < passees.length; i += SEUILS_PAQUET) {
    const { data, error } = await admin.from("event_attendees").select("event_id,user_id,rsvp,checked_in_at")
      .in("event_id", passees.slice(i, i + SEUILS_PAQUET)).limit(MAX_LIGNES_POSTGREST);
    if (error) throw error;
    if ((data || []).length >= MAX_LIGNES_POSTGREST) partiel = true;
    participations.push(...((data || []) as Record<string, unknown>[]));
  }
  return seuilsLancement({ actifs, rencontres, participations, mesurables, partiel }, maintenant);
}

async function lireCroissance(admin: Admin) {
  const { data, error } = await admin.rpc("pilotage_croissance", { p_jours: 30 });
  if (error) { if (estObjetAbsent(error)) return { absente: true, migration: MIGRATION_CROISSANCE }; throw error; }
  return croissance(data);
}

async function lireCapacite(admin: Admin) {
  // Connexions : depuis le 2026-09-20 seuls les COMPTES ouvrent le temps réel,
  // donc « appareils de comptes actifs sur 5 min » approche le compteur Supabase.
  const aud = await audience(admin, 300);
  const connexions = aud.connexions;
  // La jauge de télémétrie montre le mur qui AVEUGLE la veille quand
  // pilotage_audience le rend (réservoir des anciens sous trg_debit_lot) ;
  // sinon le total reçu sur 60 s contre 3 000, comme avant.
  const mur = aud.exact ? mesureAveugle(aud) : null;
  const telemetrie = mur ? mur.mesure : await compter(admin.from("telemetry_events").select("id", { count: "exact", head: true }).gte("received_at", ilYa(60e3)));
  // Le nombre de profils ne mesure pas les envois SMTP : Google, renvois et
  // récupérations suivent d'autres chemins. Le quota reste à vérifier sur Brevo.
  let base: number | null = null, stockage: number | null = null;
  const { data: m, error } = await admin.rpc("pilotage_mesures");
  if (!error && m) {
    base = Number(m.base_octets) || null;
    stockage = Object.values((m.stockage || {}) as Record<string, number>).reduce((a, b) => a + Number(b || 0), 0);
  }
  return { jauges: jauges({ connexions, base, stockage, telemetrie, telemetriePlafond: mur ? mur.plafond : null }), mesuresServeur: !error, connexionsExactes: aud.exact, connexionsTronquees: aud.tronque };
}

async function lireDisponibilite(admin: Admin) {
  const [repond, memoire] = await Promise.all([sonder(), lireEtatMemorise(admin)]);
  const mem = memoire.etat;
  return { repond, depuis: mem && mem.dispo === repond ? (mem.dispoDepuis || null) : null, veilleLe: mem ? mem.le : null };
}

async function lireAlertes(admin: Admin) {
  const uids = await uidsPilotes(admin);
  if (!uids.length) return { appareils: 0 };
  const n = await compter(admin.from("push_subscriptions").select("endpoint", { count: "exact", head: true }).in("user_id", uids));
  // `accuse` : l'adresse d'accusé est-elle là, et sous quelle FORME (jamais une valeur).
  return { appareils: n, vapid: !!Deno.env.get("VAPID_PUBLIC_KEY"), accuse: { mesurable: !!ACCUSE, ...ADRESSE.diag } };
}

// ─── GitHub ─────────────────────────────────────────────────────────────────
function gh(chemin: string, init: RequestInit = {}) {
  const headers: Record<string, string> = { "Accept": "application/vnd.github+json", "User-Agent": "passio-pilotage", "X-GitHub-Api-Version": "2022-11-28" };
  if (JETON_GH) headers.Authorization = `Bearer ${JETON_GH}`;
  if (init.body) headers["Content-Type"] = "application/json";
  return fetch("https://api.github.com" + chemin, { signal: AbortSignal.timeout(10000), ...init, headers: { ...headers, ...(init.headers || {}) } });
}

let cacheGh: { at: number; val: unknown } | null = null;
// Les PR ouvertes se lisent sur au plus trois pages de cent (lireGithub) : au-delà, c'est dit à l'écran.
const PR_PAGES_MAX = 3;
// Les issues ouvertes sous UN filtre (`labels=…`, `creator=…`), jusqu'à ISSUES_PAR_FILTRE_MAX.
type IssueBrute = { number: number; [cle: string]: unknown };
async function lireIssuesFiltre(filtre: string): Promise<{ lignes: IssueBrute[]; tronque: boolean }> {
  const lignes: IssueBrute[] = [];
  for (let page = 1; page <= ISSUES_PAR_FILTRE_MAX / 100; page++) {
    const r = await gh(`/repos/${DEPOT}/issues?state=open&per_page=100&${filtre}&page=${page}`);
    if (!r.ok) throw new Error("GitHub HTTP " + r.status);
    const lot = await r.json();
    if (!Array.isArray(lot)) throw new Error("GitHub : liste d'issues illisible");
    lignes.push(...(lot as IssueBrute[]));
    if (lot.length < 100) return { lignes, tronque: false };
  }
  return { lignes, tronque: true };
}

async function lireGithub() {
  // Sans jeton, GitHub accorde 60 lectures/heure par adresse : réponse gardée
  // 2 min dans l'isolat (un bonus quand il survit, jamais une garantie).
  if (cacheGh && Date.now() - cacheGh.at < 120e3) return cacheGh.val;
  // La première page des issues ouvertes, tous auteurs confondus : dans la marche normale (moins
  // de cent issues ouvertes), c'est TOUT ce qu'il y a à lire.
  const res = await gh(`/repos/${DEPOT}/issues?state=open&per_page=100`);
  // La raison d'un refus est dite au pilote (erreursLecture) : sans jeton,
  // GitHub accorde 60 lectures par heure à une adresse PARTAGÉE avec d'autres
  // projets — c'est ce qui rendait la veille aveugle par moments.
  if (!res.ok) throw new Error("GitHub HTTP " + res.status + (res.headers.get("x-ratelimit-remaining") === "0" ? " (limite de lecture atteinte" + (JETON_GH ? ")" : ", pas de jeton)") : ""));
  // La fin du jeton, annoncée par GitHub à chaque réponse : dite une semaine avant (aFaire).
  const finJeton = Date.parse(res.headers.get("github-authentication-token-expiration") || "");
  let brut = (await res.json()) as IssueBrute[];
  // Les DIX dernières exécutions de chaque workflow (2026-11-12, resumerRuns) : ce qui compte est la
  // dernière qui a TRANCHÉ — un échec ne se cache plus derrière l'exécution suivante encore en
  // cours, ni derrière une exécution évincée de la file. Seules NOS exécutions comptent
  // (EVENEMENTS_RUNS : `push` pour la mise en ligne, planifiée ou relancée pour les deux autres ;
  // jamais celle d'une PR d'un fork dont la branche s'appelle `main`). Une lecture refusée ou
  // muette se NOTE (`runsNonLus`) : un null se lisait comme « rien à dire ».
  const runsNonLus: string[] = [];
  const run = async (cle: "deploy" | "sentinelle" | "veille" | "securite" | "fonctions", f: string) => {
    const opts = { evenements: EVENEMENTS_RUNS[cle], depot: DEPOT };
    // Une lecture FILTRÉE PAR GITHUB par événement qui lance le workflow (2026-11-12, seconde relecture de #848) :
    // filtrées ici seulement, dix exécutions de la PR d'un fork (branche « main ») occupaient les dix places et les
    // nôtres n'étaient pas lues — `runs.sentinelle` à null, l'orange « n'a pas tourné depuis plus de 8 h » (3 h depuis le 21/11) disparaissait.
    const lectures = await Promise.all((EVENEMENTS_RUNS[cle] as string[]).map(async (ev) => {
      const r = await gh(`/repos/${DEPOT}/actions/workflows/${f}/runs?branch=main&exclude_pull_requests=true&event=${ev}&per_page=10`).catch(() => null);
      const lu = r && r.ok ? await r.json().catch(() => null) : null;
      return lu && Array.isArray(lu.workflow_runs) ? lu.workflow_runs : null;
    }));
    if (lectures.some((l) => !l)) { runsNonLus.push(cle); return null; }
    const j = { workflow_runs: lectures.flat() };
    // Une RELANCE en cours (`gh run rerun`) garde son identifiant et vide sa conclusion : sa
    // tentative précédente se relit, et se range juste derrière elle (même date de création, tri
    // stable). Illisible, le workflow est « non lu » : on ne conclut pas à un retour au calme.
    const aRelire = new Map((tentativesARelire(j.workflow_runs, opts) as { id: number; tentative: number }[]).map((x) => [x.id, x.tentative]));
    const nonLu = () => { if (!runsNonLus.includes(cle)) runsNonLus.push(cle); };
    const liste: Record<string, unknown>[] = [];
    for (const brutRun of j.workflow_runs as Record<string, unknown>[]) {
      liste.push(brutRun);
      // De la tentative d'avant vers les plus anciennes, jusqu'à celle qui a tranché (une tentative
      // annulée ne dit rien non plus). Au-delà de TENTATIVES_RELUES_MAX : « non lu », on ne conclut pas.
      let tentative = aRelire.get(brutRun.id as number) || 0;
      for (let lues = 0; tentative >= 1; tentative--, lues++) {
        if (lues >= TENTATIVES_RELUES_MAX) { nonLu(); break; }
        const ra = await gh(`/repos/${DEPOT}/actions/runs/${brutRun.id}/attempts/${tentative}`).catch(() => null);
        const ja = ra && ra.ok ? await ra.json().catch(() => null) : null;
        if (!ja || typeof ja !== "object") { nonLu(); break; }
        liste.push(ja as Record<string, unknown>);
        if (runATranche(ja)) break;
      }
    }
    return resumerRuns(liste, opts);
  };
  // Les PR ouvertes, par pages de cent, jusqu'à PR_PAGES_MAX (2026-11-12, seconde relecture de #848) : lues sur 50, cinquante
  // PR de forks plus récentes faisaient sortir un correctif armé de la liste — il devenait un « chantier », et la ligne
  // « a changé depuis ton Régler » disparaissait. Le CORPS se lit dans la même promesse : lu après coup, un corps illisible
  // devenait une liste vide sans rien dire. Au-delà des pages lues, c'est dit (`prNonLues`).
  // Une page en échec GARDE les pages déjà lues (relecture de #866) : les jeter faisait passer un correctif
  // récent, et sa ligne « a changé depuis ton Régler », derrière la ligne « non lues ». Une PR non lue reste
  // un chantier (`infosPr` absente → externe) : jamais un bouton qui met en ligne à l'aveugle.
  const lirePulls = async (): Promise<{ ok: boolean; lignes: IssueBrute[]; raison: string | null }> => {
    const lignes: IssueBrute[] = [];
    for (let page = 1; page <= PR_PAGES_MAX; page++) {
      const r = await gh(`/repos/${DEPOT}/pulls?state=open&per_page=100&page=${page}`).catch(() => null);
      if (!r || !r.ok) return { ok: false, lignes, raison: r ? "GitHub HTTP " + r.status : "GitHub muet" };
      const lot = await r.json().catch(() => null);
      if (!Array.isArray(lot)) return { ok: false, lignes, raison: "GitHub : liste des PR illisible" };
      lignes.push(...(lot as IssueBrute[]));
      if (lot.length < 100) return { ok: true, lignes, raison: null };
    }
    // Trois pages pleines : une lecture d'UNE ligne dit s'il en reste — trois cents PR tout juste ne sont pas
    // « plus de trois cents » (relecture de #866). Illisible, on ne sait pas : c'est dit aussi.
    const r = await gh(`/repos/${DEPOT}/pulls?state=open&per_page=1&page=${PR_PAGES_MAX * 100 + 1}`).catch(() => null);
    const reste = r && r.ok ? await r.json().catch(() => null) : null;
    if (Array.isArray(reste) && reste.length === 0) return { ok: true, lignes, raison: null };
    return { ok: true, lignes, raison: Array.isArray(reste)
      ? "plus de " + PR_PAGES_MAX * 100 + " PR ouvertes : les plus anciennes ne sont pas lues"
      : PR_PAGES_MAX * 100 + " PR lues, la suite n'a pas pu l'être (" + (r ? "GitHub HTTP " + r.status : "GitHub muet") + ")" };
  };
  // Le scan de sécurité du lundi (`securite`) : lu pour être DIT, à trier par Benjamin — jamais réparé (RUNS_REPARABLES).
  // Le déploiement des fonctions serveur (`fonctions`, 2026-11-21) : de même — son run rouge (une fonction retenue,
  // une fumée cassée) ne se voyait nulle part, du 20 au 21/11.
  const [sentinelle, veille, deploy, securite, fonctions, pulls] = await Promise.all([run("sentinelle", "sentinelle-autonome.yml"), run("veille", "veille-production.yml"), run("deploy", "deploy.yml"), run("securite", "securite.yml"), run("fonctions", "edge-functions.yml"), lirePulls()]);
  const listePr = pulls.lignes;
  // CENT issues ouvertes ou plus : le dépôt est PUBLIC, n'importe qui en ouvre. Lire « les N plus
  // récentes » laissait un sujet `humain` se cacher derrière du bruit (D-18) — et dire « lecture
  // partielle » tant que le bruit est là donnait à un tiers le moyen de figer la veille
  // (contre-revue du 12/11). On lit donc CE QUI EST SUIVI, par des filtres qu'un tiers ne peut pas
  // noyer : un label ne se pose qu'avec le droit d'écrire, `creator` est le pilote (sa pause, ses
  // réparations sans label), et les PR ont leur propre lecture.
  let issuesTronquees = false;
  if (Array.isArray(brut) && brut.length >= 100) {
    const filtres = [...(LABELS_SUIVIS as string[]).map((l) => "labels=" + encodeURIComponent(l)), "creator=" + PILOTE_GITHUB];
    const lots = await Promise.all(filtres.map((f) => lireIssuesFiltre(f)));
    issuesTronquees = lots.some((l) => l.tronque);
    const vues = new Map<number, IssueBrute>();
    for (const l of lots) for (const i of l.lignes) vues.set(i.number, i);
    for (const p of listePr) if (!vues.has(p.number)) vues.set(p.number, { ...p, pull_request: {} });
    brut = [...vues.values()].sort((a, b) => b.number - a.number);
  }
  // Seule une pause ouverte par le PILOTE compte (sentinelle-autonome.yml :
  // `--author PASSIO74`) : le dépôt est public, n'importe qui ouvre une issue.
  // Une réparation du PILOTE reste suivie SANS label : un jeton sans « Issues:
  // write » le fait tomber en silence, et la filtrer sur le label la rendait
  // invisible — 16 « [RÉPARER] #627 » ouvertes du 24 au 25/10, une par toucher.
  const issues = (Array.isArray(brut) ? brut : []).map((i) => ({ ...resumerIssue(i), pause: estPauseDuPilote(i), reparation: estReparationDuPilote(i), confiee: reparationConfiee(i) }))
    .filter(issueSuivie);
  // Correctif de la chaîne ou chantier en cours (resumerPr) ? Illisible, la PR reste
  // un chantier — jamais un bouton qui met en ligne à l'aveugle — et c'est dit (`prNonLues`).
  const infosPr = new Map(listePr.map((p) => [p.number, resumerPr(p, DEPOT)]));
  const suivies = issues.map((i) => (i.pr ? { ...i, ...(infosPr.get(i.numero) || { externe: true, correctif: false, autoFusion: false, brouillon: false }) } : i));
  // `luLe` : l'heure de CETTE lecture — la réponse peut sortir du cache (2 min).
  const val: Record<string, unknown> = { issues: suivies, runs: { sentinelle, veille, deploy, securite, fonctions }, pause: issues.some((i) => i.pause), luLe: new Date().toISOString(), prNonLues: pulls.raison, jetonExpire: Number.isFinite(finJeton) ? new Date(finJeton).toISOString() : null };
  // `runsNonLus` : ceux que le voyant lit (RUNS_DU_VOYANT) tiennent la VEILLE (on ne sait pas si la mise en
  // ligne a réussi) ; `partiel` dit à l'ÉCRAN tout ce qui manque, issues comprises — elles ne figent jamais la veille.
  val.runsNonLus = runsNonLus;
  val.partiel = partielGithub({ runsNonLus, issuesTronquees });
  val.aReparer = aReparer(val);
  // Une lecture en partie n'est pas gardée : la suivante réessaie tout de suite.
  if (!(val.partiel as string[]).length) cacheGh = { at: Date.now(), val };
  return val;
}

const sansJeton = () => json({ error: "Geste indisponible : le secret PILOTAGE_GITHUB_TOKEN n'est pas posé sur la fonction." }, 501);
// Un refus de droit dit QUEL droit donner : « HTTP 403 » seul ne mène nulle part.
const refusDroit = (statut: number, droit: string) => (statut === 401 ? " Le jeton du pilotage a expiré : renouvelle-le sur GitHub, puis dans les secrets de la fonction." : statut === 403 ? ` Le jeton du pilotage n'a pas ce droit : donne-lui « ${droit} » en lecture et écriture (page du jeton sur GitHub, Edit).` : "");
const numeroValide = (n: number) => Number.isInteger(n) && n > 0 && n < 1e7;

async function relancer(admin: Admin, cible: string) {
  const r = Object.hasOwn(RELANCES, cible) ? RELANCES[cible as keyof typeof RELANCES] : null;
  if (!r) return json({ error: "Relance inconnue." }, 400);
  if (!JETON_GH) return sansJeton();
  // Un double toucher ne lance pas deux exécutions (2026-11-12, pilotage-chemins ⑯) : un créneau
  // ATOMIQUE par workflow (prendreCreneau : sa minute et la suivante), rendu si GitHub refuse.
  // Une base qui ne répond pas ne ferme pas le bouton — relancer une lecture ne change rien en
  // production — mais le dit aux journaux.
  const creneau = await prendreCreneau(admin, "systeme:pilotage", "pilotage-relance-" + cible, SECRET_GESTES);
  if (!creneau.ok && creneau.raison === "pris") return json({ error: "Cette relance vient de partir : son résultat s'affiche sur sa ligne dans la minute." }, 409);
  if (!creneau.ok) console.warn("pilotage : relance sans verrou " + JSON.stringify({ code: (creneau as { code?: string }).code || "?" }));
  // L'heure AVANT l'envoi : le run que GitHub crée ensuite part après elle (suiviRelance).
  const demande = new Date().toISOString();
  const res = await gh(`/repos/${DEPOT}/actions/workflows/${r.fichier}/dispatches`, { method: "POST", body: JSON.stringify({ ref: "main" }) }).catch(() => null);
  // GitHub MUET (délai dépassé) n'est pas un refus : la relance est peut-être partie. Le créneau reste
  // pris (deux minutes au plus) et l'écran ne promet rien — une réponse perdue n'est ni un succès ni un échec.
  // Un 5xx est aussi ambigu qu'un délai : GitHub a pu lancer l'exécution avant de répondre.
  if (!res || res.status >= 500) return json({ error: "GitHub n'a pas répondu" + (res ? " (HTTP " + res.status + ")" : "") + " : la relance est peut-être partie. Relis l'écran dans une minute avant de retoucher." }, 502);
  if (res.status !== 204) {
    await rendreCreneau(admin, creneau);
    return json({ error: `GitHub a refusé la relance (HTTP ${res.status}).` + refusDroit(res.status, "Actions") }, 502);
  }
  cacheGh = null; // pour que l'écran voie l'exécution partir, sans attendre le cache de 2 min
  // La relance est NOTÉE (2026-11-07) : chaque ligne qui relance la suit jusqu'au
  // résultat, quel que soit l'isolat qui sert l'écran. Le geste est parti même si
  // la note échoue : on le dit, sans le défaire.
  let suivie = true;
  try {
    const { error } = await admin.from("analytics_events").insert({ user_id: "systeme:pilotage", event: EVT_GESTE, properties: { geste: "relancer", cible, demande } });
    if (error) { suivie = false; console.warn("pilotage : relance non notée " + String((error as { code?: string }).code || "")); }
  } catch { suivie = false; console.warn("pilotage : relance non notée (base injoignable)"); }
  return json({ ok: true, suivie, message: "Lancé : " + r.libelle + (suivie ? ". Le résultat s'affiche sur sa ligne dans la minute." : ". Le suivi n'a pas pu être noté : relis dans une minute.") });
}

// Les auto-fusions ARMÉES depuis le téléphone, trente jours (sept laissaient une auto-fusion encore armée sans
// comparaison — seconde relecture de #848) : numéro de PR → version armée (la plus récente). Seule la fonction écrit sous « systeme:pilotage ».
async function lireFusionsArmees(admin: Admin) {
  const { data, error } = await admin.from("analytics_events").select("properties,created_at").eq("event", EVT_GESTE).eq("user_id", "systeme:pilotage")
    .eq("properties->>geste", "fusion_armee").gte("created_at", ilYa(30 * 864e5)).order("created_at", { ascending: false }).limit(100);
  if (error) throw error;
  const out: Record<string, string> = {};
  for (const l of (data || []) as { properties: { geste?: unknown; numero?: unknown; sha?: unknown } | null }[]) {
    const p = l.properties || {};
    if (p.geste !== "fusion_armee" || !Number.isInteger(p.numero) || !shaValide(p.sha)) continue;
    if (!out[String(p.numero)]) out[String(p.numero)] = p.sha as string;
  }
  return out;
}

// Les relances demandées depuis le téléphone (2026-11-07) : la plus récente par
// cible, sur la fenêtre où l'écran la suit. Seule la fonction écrit sous
// « systeme:pilotage » (analytics_insert_own : user_id = auth.uid()) ; l'heure est
// celle d'AVANT l'envoi, sinon celle de la note.
async function lireRelances(admin: Admin) {
  const { data, error } = await admin.from("analytics_events").select("properties,created_at").eq("event", EVT_GESTE).eq("user_id", "systeme:pilotage")
    .gte("created_at", ilYa(RELANCE_SUIVIE_MS)).order("created_at", { ascending: false }).limit(20);
  if (error) throw error;
  const out: Record<string, string> = {};
  for (const l of (data || []) as { properties: { geste?: unknown; cible?: unknown; demande?: unknown } | null; created_at: string }[]) {
    const p = l.properties || {};
    if (p.geste !== "relancer" || typeof p.cible !== "string" || !Object.hasOwn(RELANCES, p.cible) || out[p.cible]) continue;
    out[p.cible] = Number.isFinite(dateUtc(p.demande)) ? String(p.demande) : String(l.created_at);
  }
  return out;
}

async function fusionner(admin: Admin, n: number, shaVu: unknown) {
  if (!numeroValide(n)) return json({ error: "Numéro invalide." }, 400);
  // La version VUE à l'écran est exigée (2026-11-12, pilotage-chemins ⑱). Le geste ne portait que le
  // numéro : la fonction relisait la PR et fusionnait la tête DU MOMENT — un commit poussé entre
  // l'affichage et le toucher partait en ligne sans que le pilote l'ait vu.
  if (!shaValide(shaVu)) return json({ error: "Relis d'abord l'écran : la version à mettre en ligne doit être celle que tu as vue." }, 400);
  if (!JETON_GH) return sansJeton();
  const pr = await gh(`/repos/${DEPOT}/pulls/${n}`);
  if (!pr.ok) return json({ error: "PR introuvable." }, 404);
  const p = await pr.json();
  if (p.state !== "open" || p.draft) return json({ error: "Cette PR n'est pas ouverte, ou elle est en brouillon." }, 409);
  // La règle d'écran (« une PR de fork ne se fusionne pas d'ici ») devient une règle serveur (audit 2026-11-06).
  if (!fusionAutorisee(p, DEPOT)) return json({ error: "Cette PR ne se fusionne pas d'ici (dépôt tiers)." }, 403);
  if (p.head.sha !== shaVu) return json({ error: "Ce correctif a changé depuis que tu l'as vu : relis l'écran, puis touche de nouveau." }, 409);
  // GitHub refuse à son tour si la tête bouge entre cette lecture et la fusion (`sha`).
  const r = await gh(`/repos/${DEPOT}/pulls/${n}/merge`, { method: "PUT", body: JSON.stringify({ merge_method: "merge", sha: shaVu }) });
  cacheGh = null;
  if (r.ok) return json({ ok: true, message: "C'est parti : la mise en ligne suit toute seule." });
  const j = await r.json().catch(() => ({}));
  // Née d'un robot, la PR d'une réparation n'a AUCUN test (2026-12-19) : l'armer la laissait « part en
  // ligne » pour toujours, puis « n'arrive pas à partir ». Le geste du pilote lance d'abord ses tests.
  if (r.status === 405 && p.mergeable !== false && await testsJamaisLances(p, shaVu as string)) {
    const relance = await relancerTests(n, shaVu as string);
    if (relance !== "lancee") return json({ error: MOTS_RELANCE[relance] }, relance === "changee" ? 409 : 502);
    p.auto_merge = null; // fermer une PR désarme son auto-fusion : elle se réarme plus bas
  }
  // Les tests tournent encore : un seul geste quand même. GitHub fusionnera SEUL
  // quand tout sera vert, et rien d'autre : un rouge arrête la PR, la protection
  // de `main` (CI, contre-revue) reste entière. C'est le geste du pilote qui arme,
  // jamais la machine : une réparation n'est jamais fusionnée sans lui.
  // Déjà armée (un premier « Régler », puis la tête a bougé) : ce toucher VALIDE la version du
  // moment — rien à réarmer, seule la note change.
  if (r.status === 405 && p.mergeable !== false && (!!p.auto_merge || await armerAutoFusion(String(p.node_id || ""), shaVu as string))) {
    cacheGh = null;
    // La version ARMÉE se note (2026-11-12, contre-revue) : l'auto-fusion de GitHub SUIT la branche —
    // armée sur X, elle fusionnera Y si un compte qui a le droit d'écrire pousse Y et que Y passe les
    // tests. L'écran compare la tête à cette note (aFaire : « a changé depuis ton Régler »).
    let notee = false;
    try {
      const { error } = await admin.from("analytics_events").insert({ user_id: "systeme:pilotage", event: EVT_GESTE, properties: { geste: "fusion_armee", numero: n, sha: shaVu } });
      notee = !error;
    } catch { /* la fusion est armée ; seule la comparaison manquera */ }
    // Sans la note, l'écran ne pourra pas comparer : il ne le promet pas.
    return json({ ok: true, message: "Les tests tournent encore : il partira en ligne tout seul dès qu'ils sont verts." + (notee ? " Si le correctif change d'ici là, l'écran te le dira." : "") });
  }
  if (p.mergeable === false) return json({ error: "Ce correctif est en conflit avec la version en ligne : refuse-le, puis relance la réparation." }, 409);
  return json({ error: r.status === 405 ? "Pas encore fusionnable : tests en échec ou contre-revue manquante." : `GitHub a refusé (HTTP ${r.status}) ${String(j.message || "").slice(0, 120)}` + refusDroit(r.status, "Pull requests » et « Contents") }, 409);
}

// GitHub ne lance aucun test sur une PR ouverte par `github-actions` : ses exécutions attendent une
// approbation (`action_required`) ou n'existent pas. Seulement pour la chaîne de réparation, dans CE
// dépôt. Illisible = on ne touche à rien.
async function testsJamaisLances(p: { user?: { login?: string }; head?: { ref?: string }; base?: { ref?: string } }, tete: string): Promise<boolean> {
  if (p.user?.login !== "github-actions[bot]" || p.base?.ref !== "main" || !/^claude\/issue-\d+-\d+$/.test(String(p.head?.ref || ""))) return false;
  const r = await gh(`/repos/${DEPOT}/actions/runs?head_sha=${tete}&per_page=100`);
  if (!r.ok) return false;
  const j = await r.json().catch(() => null) as { workflow_runs?: { conclusion?: string | null }[] } | null;
  return !!j && Array.isArray(j.workflow_runs) && j.workflow_runs.every((x) => x.conclusion === "action_required");
}

// Fermer puis rouvrir au nom du pilote : l'événement `reopened` porte son compte et la CI part — le même
// remède que `relancer-ci-sentinelle` (claude-code.yml). Rien n'est fusionné ici ; la CI décide. Une PR
// fermée par ce geste ne doit pas le rester : trois essais espacés, puis on DIT qu'elle est fermée (l'écran
// ne sait pas rouvrir). La tête rouverte doit être celle que le pilote a vue.
type Relance = "lancee" | "refusee" | "fermee" | "changee";
const MOTS_RELANCE: Record<Exclude<Relance, "lancee">, string> = {
  refusee: "Les tests de ce correctif n'ont pas pu être lancés : rien ne part en ligne. Réessaie dans un instant, ou refuse-le.",
  fermee: "Ce correctif a été fermé pour relancer ses tests, et GitHub n'a pas voulu le rouvrir : rien ne part en ligne. Rouvre-le sur GitHub, ou relance la réparation.",
  changee: "Ce correctif a changé depuis que tu l'as vu : relis l'écran, puis touche de nouveau.",
};
async function relancerTests(n: number, tete: string): Promise<Relance> {
  const poser = (state: string) => gh(`/repos/${DEPOT}/pulls/${n}`, { method: "PATCH", body: JSON.stringify({ state }) }).catch(() => null);
  const fermee = await poser("closed");
  // Un refus net : elle est restée ouverte. Sans réponse, elle est peut-être fermée : on rouvre quand même.
  if (fermee && !fermee.ok && fermee.status < 500) return "refusee";
  for (let essai = 0; essai < 3; essai++) {
    if (essai) await new Promise((fini) => setTimeout(fini, essai * 500));
    const r = await poser("open");
    if (!r || !r.ok) continue;
    const q = await r.json().catch(() => null) as { head?: { sha?: string } } | null;
    return q?.head?.sha === tete ? "lancee" : "changee";
  }
  return "fermee";
}

// L'auto-fusion native de GitHub, celle que `gh pr merge --auto --squash` arme pour la Sentinelle.
// `expectedHeadOid` (2026-11-12) : GitHub refuse d'ARMER si la tête n'est plus la version vue.
// ⚠️ Il ne le contrôle qu'à l'armement. Ensuite l'auto-fusion suit la branche : un commit poussé par
// un compte qui a le droit d'écrire sera fusionné s'il passe les tests (GitHub ne désarme que sur le
// push d'un compte SANS ce droit). D'où la note `fusion_armee` de fusionner() et la ligne de l'écran.
async function armerAutoFusion(idPr: string, tete: string): Promise<boolean> {
  if (!idPr || !shaValide(tete)) return false;
  const r = await gh("/graphql", { method: "POST", body: JSON.stringify({
    query: "mutation($id: ID!, $tete: GitObjectID!) { enablePullRequestAutoMerge(input: { pullRequestId: $id, mergeMethod: SQUASH, expectedHeadOid: $tete }) { clientMutationId } }",
    variables: { id: idPr, tete },
  }) });
  if (!r.ok) return false;
  const j = await r.json().catch(() => null);
  return !!j && !(Array.isArray(j.errors) && j.errors.length);
}

async function fermer(n: number) {
  if (!numeroValide(n)) return json({ error: "Numéro invalide." }, 400);
  if (!JETON_GH) return sansJeton();
  const r = await gh(`/repos/${DEPOT}/issues/${n}`, { method: "PATCH", body: JSON.stringify({ state: "closed", state_reason: "not_planned" }) });
  cacheGh = null;
  if (!r.ok) return json({ error: `GitHub a refusé (HTTP ${r.status}).` + refusDroit(r.status, "Issues") }, 502);
  return json({ ok: true, message: "Fermé." });
}

async function pause(activer: boolean) {
  if (!JETON_GH) return sansJeton();
  cacheGh = null;
  // Les issues du PILOTE seulement (`creator`, 2026-11-12) : sur un dépôt public, cent issues
  // d'inconnus poussaient la pause hors de la première page — « Reprendre » ne la trouvait plus,
  // « Mettre en pause » en ouvrait une seconde.
  const res = await gh(`/repos/${DEPOT}/issues?state=open&creator=${PILOTE_GITHUB}&per_page=100`);
  if (!res.ok) return json({ error: "GitHub illisible." }, 502);
  const ouvertes = ((await res.json()) as { number: number; title: string; pull_request?: unknown; user?: { login?: string } }[]).filter((i) => !i.pull_request && estPauseDuPilote(i));
  if (activer) {
    if (ouvertes.length) return json({ ok: true, message: "La Sentinelle était déjà en pause." });
    const r = await gh(`/repos/${DEPOT}/issues`, { method: "POST", body: JSON.stringify({ title: TITRE_PAUSE, body: "Pause demandée depuis le pilotage téléphone. Fermer cette issue (ou « Reprendre » dans le pilotage) relance la Sentinelle." }) });
    if (!r.ok) return json({ error: `GitHub a refusé (HTTP ${r.status}).` }, 502);
    return json({ ok: true, message: "Sentinelle en pause." });
  }
  for (const i of ouvertes) await gh(`/repos/${DEPOT}/issues/${i.number}`, { method: "PATCH", body: JSON.stringify({ state: "closed" }) });
  return json({ ok: true, message: ouvertes.length ? "Sentinelle relancée." : "La Sentinelle n'était pas en pause." });
}

async function traiterSignalement(admin: Admin, id: string, statut: string) {
  if (!id || id.length > 100) return json({ error: "Signalement invalide." }, 400);
  if (!STATUTS_SIGNALEMENT.includes(statut)) return json({ error: "Statut invalide." }, 400);
  const { data, error } = await admin.from("reports").update({ status: statut, handled_at: new Date().toISOString(), handled_note: "pilotage téléphone" })
    .eq("id", id).or("status.is.null,status.eq.open").select("id");
  if (error) return json({ error: "Écriture refusée." }, 502);
  if (!data || !data.length) return json({ error: "Déjà traité, ou introuvable." }, 404);
  return json({ ok: true, message: statut === "handled" ? "Signalement traité." : "Signalement rejeté." });
}

// ─── Réparer : une issue `[RÉPARER] …` confiée à Claude (claude-code.yml) ──────
// La cible est RE-VÉRIFIÉE ici depuis GitHub (jamais crue du téléphone) : une
// issue doit être ouverte et réparable, une exécution doit être en échec.
// L'issue est confiée PAR SON OUVERTURE (2026-10-25) : son corps commence par
// l'ordre fixe `@claude …` (corpsReparation), que claude-code.yml accepte sur
// l'événement `opened` d'une issue de PASSIO74. Ouvrir est le seul geste que
// GitHub accorde au jeton sans « Issues: write » (label et commentaire refusés,
// #653 et #657). Et c'est UN SEUL événement : AUCUN label à la création — le
// corps portant la mention, chaque `labeled` lancerait un agent de plus, et
// plusieurs événements dans la même seconde rejouent la course du 10 au 12/09
// (le run qui travaille évincé de la file de concurrence).
const attendre = (ms: number) => new Promise((r) => setTimeout(r, ms)); // sert au retour arrière (version servie)
// UN PROBLÈME, UNE RÉPARATION, UN AGENT (2026-11-12). La garde était « lire GitHub, puis ouvrir » :
// deux touchers au même instant lisaient tous deux « aucune réparation en cours » et ouvraient
// deux issues — deux agents sur le même problème (pilotage-chemins ㉒ ; les 16 doublons de #627
// du 24/10 avaient une autre cause, même effet). Le verrou est un créneau ATOMIQUE de dix
// minutes par cible (prendreCreneau, clé primaire sous HMAC) ; il se rend si GitHub refuse.
// Échec FERMÉ, à la différence d'une relance : ouvrir une réparation lance un agent.
const REPARATION_VERROU_MS = 10 * 60e3;
async function verrouReparation(admin: Admin, cle: string) {
  const creneau = await prendreCreneau(admin, "systeme:pilotage", "pilotage-reparer-" + cle, SECRET_GESTES, Date.now(), REPARATION_VERROU_MS);
  if (creneau.ok) return { creneau, refus: null };
  const pris = creneau.raison === "pris";
  if (!pris) console.warn("pilotage : réparation sans verrou, refusée " + JSON.stringify({ code: (creneau as { code?: string }).code || "?" }));
  return { creneau: null, refus: json({ error: pris ? "Une réparation vient d'être demandée pour ce problème : elle apparaît ici dans la minute." : "La base ne répond pas : la réparation n'est pas partie. Réessaie dans un instant." }, pris ? 409 : 503) };
}
async function reparer(admin: Admin, corps: Record<string, unknown>) {
  if (!JETON_GH) return sansJeton();
  const cible = String(corps.cible || "");
  const demande = cible === "issue" ? { cible, numero: Number(corps.numero) }
    : cible === "run" ? { cible, cle: String(corps.cle || "") } : null;
  if (!demande || !titreReparation(demande)) return json({ error: "Cible de réparation invalide." }, 400);
  cacheGh = null;
  let etatGh: { aReparer: { cible: string; numero?: number; cle?: string; url: string | null; enCours: number | null }[]; issues: { numero: number; titre: string; pr: boolean; labels?: string[]; confiee?: boolean }[] };
  try { etatGh = await lireGithub() as typeof etatGh; } catch { return json({ error: "GitHub illisible." }, 502); }
  const c = etatGh.aReparer.find((x) => x.cible === demande.cible && (x.cible === "issue" ? x.numero === (demande as { numero: number }).numero : x.cle === (demande as { cle: string }).cle));
  if (!c) return json({ error: "Rien à réparer ici : le problème est déjà réglé, ou il est déjà entre les mains de la Sentinelle." }, 409);
  const cleVerrou = c.cible === "issue" ? "issue-" + c.numero : "run-" + c.cle;
  if (c.enCours) return reconfier(admin, cleVerrou, c.enCours, etatGh.issues);
  const ouvertes = etatGh.issues.filter((i) => !i.pr && estReparation(i.titre)).length;
  if (ouvertes >= REPARATIONS_MAX) return json({ error: `Déjà ${ouvertes} réparations en cours : attends qu'une se termine.` }, 429);
  const verrou = await verrouReparation(admin, cleVerrou);
  if (verrou.refus) return verrou.refus;
  const r = await gh(`/repos/${DEPOT}/issues`, { method: "POST", body: JSON.stringify({ title: titreReparation(c), body: corpsReparation(c, DEPOT) }) }).catch(() => null);
  cacheGh = null;
  // GitHub MUET n'est pas un refus : l'issue est peut-être ouverte, et un agent avec. Le verrou RESTE
  // (dix minutes) : un second toucher ne doit pas en ouvrir une seconde sur une réponse perdue.
  if (!r || r.status >= 500) return json({ error: "GitHub n'a pas répondu" + (r ? " (HTTP " + r.status + ")" : "") + " : la réparation est peut-être partie. Relis l'écran ; si elle n'y est pas, retouche dans dix minutes." }, 502);
  if (!r.ok) {
    await rendreCreneau(admin, verrou.creneau);
    return json({ error: `GitHub a refusé l'ouverture (HTTP ${r.status}).` + refusDroit(r.status, "Issues") }, 502);
  }
  const issue = await r.json().catch(() => ({}));
  return json({ ok: true, message: `Réparation lancée (#${Number(issue.number) || "?"}) : Claude prépare le correctif, il apparaîtra ici, prêt à mettre en ligne.` });
}

// Confier APRÈS COUP une réparation qui ne porte pas la mention d'ouverture (une
// issue d'avant le 2026-10-25) : le label `claude`, puis en repli un commentaire
// `@claude` du même compte (PASSIO74), voie que le workflow accepte déjà.
// ⚠️ Les deux exigent « Issues: write » : #653 (24/10) a vu le label refusé (403),
// #657 (25/10) le label ET le commentaire (403, 403) — ouvrir passe, commenter
// non. D'où la mention à l'ouverture (reparer) ; ce chemin ne sert plus que
// « Relancer », et la réparation reste visible (estReparationDuPilote).
// Un 5xx est AMBIGU (l'ordre est peut-être passé) : on lève — reconfier garde le verrou, et la
// seconde voie n'est pas tentée : passée après un label déjà posé, elle lancerait un second agent.
const ambigu = (r: Response) => { if (r.status >= 500) throw new Error("GitHub HTTP " + r.status); return r; };
async function confier(n: number, refusLabel = 0) {
  if (!refusLabel) {
    const l = ambigu(await gh(`/repos/${DEPOT}/issues/${n}/labels`, { method: "POST", body: JSON.stringify({ labels: ["claude"] }) }));
    cacheGh = null;
    if (l.ok) return json({ ok: true, message: `Réparation lancée (#${n}) : Claude prépare le correctif, il apparaîtra ici, prêt à mettre en ligne.` });
    refusLabel = l.status;
  }
  const c = ambigu(await gh(`/repos/${DEPOT}/issues/${n}/comments`, { method: "POST", body: JSON.stringify({ body: COMMENTAIRE_CONFIER }) }));
  cacheGh = null;
  if (c.ok) return json({ ok: true, message: `Réparation lancée (#${n}, confiée par commentaire, label « claude » refusé : HTTP ${refusLabel}) : le correctif apparaîtra ici, prêt à mettre en ligne.` });
  return json({ error: `#${n} ouverte, mais GitHub refuse de la confier à Claude (label HTTP ${refusLabel}, commentaire HTTP ${c.status}). Donne au jeton PILOTAGE_GITHUB_TOKEN le droit « Issues: Read and write », puis touche « Régler ».` }, 502);
}

// Une réparation déjà ouverte : si elle n'a jamais été confiée (ni mention
// `@claude` à l'ouverture, ni label `claude`, ni commentaire `@claude` du
// pilote), on la confie maintenant — jamais deux fois, un second ordre
// lancerait un second agent.
async function reconfier(admin: Admin, cleVerrou: string, n: number, issues: { numero: number; labels?: string[]; confiee?: boolean }[]) {
  const i = issues.find((x) => x.numero === n);
  if (i && (i.confiee || (i.labels || []).includes("claude"))) return json({ ok: true, message: "Réparation déjà en cours (#" + n + ")." });
  const r = await gh(`/repos/${DEPOT}/issues/${n}/comments?per_page=100`).catch(() => null);
  if (!r || !r.ok) return json({ error: "GitHub illisible." }, 502);
  if (dejaConfiee(await r.json())) return json({ ok: true, message: "Réparation déjà confiée à Claude (#" + n + ")." });
  // Confier lance un agent : le même verrou que l'ouverture (deux touchers, un seul ordre).
  const verrou = await verrouReparation(admin, cleVerrou);
  if (verrou.refus) return verrou.refus;
  // GitHub muet ou en 5xx pendant qu'on confie : l'ordre est peut-être parti — le verrou reste, l'écran ne promet rien.
  let reponse: Response;
  try { reponse = await confier(n); }
  catch { return json({ error: "GitHub n'a pas répondu : la réparation #" + n + " est peut-être confiée. Relis l'écran ; si rien ne bouge, retouche dans dix minutes." }, 502); }
  if (!reponse.ok) await rendreCreneau(admin, verrou.creneau);
  return reponse;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}
