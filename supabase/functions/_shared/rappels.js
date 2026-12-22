// ═══════════════════════════════════════════════════════════════════════════
// RAPPELS D'ACTIVITÉ PAR PUSH — même appli fermée (2026-10-05)
//
// LE DÉFAUT. `_checkEventReminders` (app-07) rappelait une activité rejointe à
// J-7 / J-1 / H-2… mais il tourne DANS LA PAGE : il ne sonnait que si
// l'application était OUVERTE au bon moment. Application fermée = aucun rappel,
// et le rappel de H-2 (« celui qui fait effectivement VENIR ») était le plus
// sûr de ne jamais partir. Même famille que la cloche des messages privés du
// 2026-09-09. Pour un lancement dans une ville, une activité où la moitié des
// inscrits oublie de venir est une activité ratée — et une ville ratée.
//
// LE CHEMIN. La veille de pilotage (pg_cron, toutes les 5 min, fonction
// `pilotage`, action « veille ») appelle `envoyerRappels` : AUCUNE migration,
// le minuteur serveur existe déjà et tient la minute (un cron GitHub est servi
// à 41 %, avec des trous de 4 à 5 h — inutilisable pour un rappel à H-2).
//
// LES RÈGLES, toutes tenues par `rappelsDus` (PURE, éprouvée en Node par
// tests/unit/rappels.test.mjs — le même fichier que Deno déploie) :
//   ① trois paliers poussés : J-3 (entre H-72 et H-24), la veille (J-1, entre
//      H-24 et H-2) et H-2. J-3 ajouté le 2026-12-16 (retour testeurs : « pas
//      assez de relances, on oublie les événements ») — assez tôt pour
//      s'organiser, assez près pour ne pas être du bruit. Le J-7 reste dans la
//      cloche de l'application : une push une semaine avant est du bruit, et le
//      bruit fait couper les notifications ;
//   ② on ne rappelle JAMAIS ce qu'on vient de faire : une inscription prise
//      APRÈS l'ouverture du palier ne reçoit pas ce palier (s'inscrire à H-20
//      ne doit pas faire sonner le téléphone dans la seconde) ;
//   ③ une fois, pas plus : la marque `<activité>:<palier>:<compte>` est écrite
//      dans `analytics_events` AVANT l'envoi, sous `systeme:rappels:<compte>` —
//      aucun client ne peut l'écrire ni l'effacer (policy `analytics_insert_own` :
//      `user_id = auth.uid()`, et aucune policy de lecture ni de suppression),
//      donc ni la forger pour taire le rappel d'un autre, ni la supprimer pour
//      se le faire renvoyer. UN identifiant système PAR DESTINATAIRE, jamais un
//      seul pour tous : `trg_rate_limit` borne la table à 120 lignes par minute
//      ET PAR `user_id` — une seule clé aurait fait échouer le lot entier dès
//      121 rappels dus (une activité de 150 inscrits), donc plus aucun rappel,
//      jamais. Au plus une fois : une push perdue n'est pas rejouée, un doublon
//      est pire qu'un oubli. Et une fois MÊME EN PARALLÈLE : la marque porte
//      l'identifiant de sa clé (`idGeste`, HMAC sous le secret serveur — un
//      identifiant calculable laisserait un compte occuper la marque d'un autre
//      et taire son rappel), posé en « ON CONFLICT DO NOTHING » : seul le tour
//      qui l'a écrite envoie (deux veilles concurrentes avaient envoyé deux fois
//      le même J-1 le 2026-10-30) ;
//   ④ seuls les participants qui VIENNENT (`going`, `maybe` — la même liste que
//      `joinedEvents` côté client), plus l'organisateur ; jamais la liste
//      d'attente ni un refus ; jamais une activité annulée ;
//   ⑤ seul un compte RÉEL (uuid) reçoit une push ; l'identifiant d'activité est
//      vérifié avant d'entrer dans une URL (le service worker le revérifie) ;
//   ⑥ le texte vient de l'ORGANISATEUR : borné, purgé des caractères de
//      contrôle et des marques bidirectionnelles (une notification n'interprète
//      pas le HTML, mais un texte invisible y usurpe une identité) ;
//   ⑦ l'heure est dite en heure de Paris, absolue (« à 18:00 ») : une veille
//      reprise en retard ne dit jamais « dans 2 h » à 30 minutes du départ.
// ═══════════════════════════════════════════════════════════════════════════

import { envoyerPushBorne, estApns } from "./push-sur.js";
import { idGeste } from "./autonomie.js";
import { pidNeuf, avecAccuse, EVT_ENVOI } from "./reception.js";

export const FUSEAU = "Europe/Paris";
export const MARQUE_EVENEMENT = "rappel_activite";
/** Les échecs de la veille (`rappels_echec`) : une ligne par tour au plus. */
export const MARQUE_UID = "systeme:rappels";
/** L'identifiant système de la marque d'UN destinataire (voir ③). */
export const marqueUid = (uid) => MARQUE_UID + ":" + uid;
export const RSVP_RAPPELES = ["going", "maybe"];
/** Au plus tant de rappels par tour de veille : le reste part au tour suivant (5 min). */
export const MAX_PAR_TOUR = 300;
/**
 * Au plus tant de rappels par DESTINATAIRE et par tour : le reste part au tour
 * suivant. Toutes les marques d'un destinataire portent le même `user_id`
 * (`systeme:rappels:<compte>`), et `trg_rate_limit` refuse la 121ᵉ ligne de la
 * minute pour un même `user_id` — l'instruction entière tombe, donc TOUS les
 * rappels du tour, pour tout le monde, et à chaque tour. Un compte qui crée
 * 121 activités à la même heure suffisait (revue adversariale du 2026-11-06).
 */
export const MAX_PAR_COMPTE = 20;

const HEURE = 3600e3;
/** Du plus proche au plus lointain. `ouvreMs` : distance au départ où le palier s'ouvre. */
export const PALIERS = [
  { cle: "h2", ouvreMs: 2 * HEURE },
  { cle: "j1", ouvreMs: 24 * HEURE },
  { cle: "j3", ouvreMs: 72 * HEURE },
];

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const ID_ACTIVITE_RE = /^[\w-]{1,64}$/;

/** Un horodatage de la base. `date_at`/`created_at` d'`events` sont en UTC SANS fuseau (même règle que `supaTs`). */
export function dateUtc(s) {
  if (s == null || s === "") return NaN;
  if (typeof s === "number") return s;
  let t = String(s).trim().replace(" ", "T");
  if (!/[zZ]$|[+-]\d\d:?\d\d$/.test(t)) t += "Z";
  return Date.parse(t);
}

/** Le palier dû à `diff` ms du départ, ou null (passé, ou plus de 72 h). */
export function palierDu(diff) {
  if (!(diff > 0)) return null;
  for (const p of PALIERS) if (diff <= p.ouvreMs) return p;
  return null;
}

export function cleRappel(idActivite, palier, uid) {
  return idActivite + ":" + palier + ":" + uid;
}

// Caractères de contrôle, de format (marques bidirectionnelles, espaces sans
// chasse) et séparateurs de ligne — le liant U+200D (émojis composés) excepté.
const INVISIBLES_RE = /(?!‍)[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu;

/** Texte affichable dans une notification : propre, une ligne, borné en points de code. */
export function texteSur(s, max) {
  const t = String(s == null ? "" : s).replace(INVISIBLES_RE, " ").replace(/\s+/g, " ").trim();
  const pts = Array.from(t);
  return pts.length > max ? pts.slice(0, max - 1).join("") + "…" : t;
}

const fmtHeure = new Intl.DateTimeFormat("fr-FR", { timeZone: FUSEAU, hour: "2-digit", minute: "2-digit", hour12: false });
const fmtJour = new Intl.DateTimeFormat("en-CA", { timeZone: FUSEAU, year: "numeric", month: "2-digit", day: "2-digit" });
const fmtJourSemaine = new Intl.DateTimeFormat("fr-FR", { timeZone: FUSEAU, weekday: "long" });

/** « aujourd'hui » / « demain » / « samedi », jugé sur le calendrier de Paris. */
export function jourRelatif(debut, maintenant) {
  const ecart = Math.round((Date.parse(fmtJour.format(debut)) - Date.parse(fmtJour.format(maintenant))) / 864e5);
  if (ecart === 0) return "aujourd'hui";
  if (ecart === 1) return "demain";
  return fmtJourSemaine.format(debut);
}

/** « 45 min », « 2 h », « 1 h 50 ». */
export function duree(ms) {
  const min = Math.max(1, Math.round(ms / 60e3));
  if (min < 60) return min + " min";
  const h = Math.floor(min / 60), m = min % 60;
  return m ? h + " h " + String(m).padStart(2, "0") : h + " h";
}

/** Titre et corps de la notification. */
export function textesRappel(activite, debut, maintenant, palier) {
  const titre = texteSur(activite && activite.title, 60) || "Ton activité";
  const ville = texteSur(activite && activite.city, 40);
  const heure = fmtHeure.format(debut);
  const ou = ville ? " · " + ville : "";
  const jour = jourRelatif(debut, maintenant);
  const texte = palier === "h2"
    ? "Ça commence dans " + duree(debut - maintenant) + " (à " + heure + ")" + ou
    : palier === "j3"
      ? "C'est " + jour + " à " + heure + ou + " — note-le !"
      : "C'est " + jour + " à " + heure + ou;
  return { titre, texte };
}

/**
 * Les rappels à envoyer maintenant. PURE.
 * @param {{ maintenant: number,
 *           activites: Array<{id, title, city, date_at, status, author_id, created_at}>,
 *           participants: Array<{event_id, user_id, rsvp, created_at}>,
 *           dejaEnvoyes: Set<string> | string[] }} e
 */
export function rappelsDus({ maintenant, activites, participants, dejaEnvoyes, max = MAX_PAR_TOUR }) {
  const deja = dejaEnvoyes instanceof Set ? dejaEnvoyes : new Set(dejaEnvoyes || []);
  const parActivite = new Map();
  for (const p of participants || []) {
    if (!p || RSVP_RAPPELES.indexOf(p.rsvp) < 0) continue;
    const l = parActivite.get(p.event_id) || [];
    l.push({ uid: String(p.user_id || ""), inscrit: dateUtc(p.created_at) });
    parActivite.set(p.event_id, l);
  }
  const dus = [];
  // Une clé par tour : une activité lue deux fois (une ligne décalée entre deux
  // pages) ne fait pas deux rappels — l'envoi « une fois » se tient par clé.
  const prises = new Set();
  const parCompte = new Map();
  for (const a of activites || []) {
    if (!a || !ID_ACTIVITE_RE.test(String(a.id || ""))) continue;
    if (a.status === "cancelled") continue;
    const debut = dateUtc(a.date_at);
    const palier = palierDu(debut - maintenant);
    if (!palier) continue;
    const ouverture = debut - palier.ouvreMs;
    const destinataires = (parActivite.get(a.id) || []).slice();
    if (a.author_id) destinataires.push({ uid: String(a.author_id), inscrit: dateUtc(a.created_at) });
    const vus = new Set();
    for (const d of destinataires) {
      if (!UUID_RE.test(d.uid) || vus.has(d.uid)) continue;
      vus.add(d.uid);
      // Inscrit APRÈS l'ouverture du palier : il vient de le faire, on se tait.
      // (Une date illisible est traitée comme ancienne : mieux vaut rappeler.)
      if (d.inscrit > ouverture) continue;
      const cle = cleRappel(a.id, palier.cle, d.uid);
      // Une marque porte son DÉPART depuis le 2026-11-28 (sujet 137) : une activité
      // reportée est une autre échéance, son palier se rejoue. Une marque ancienne,
      // sans départ, vaut encore pour tout départ le temps de sa fenêtre (3 jours).
      if (deja.has(cle) || deja.has(cle + "|" + debut) || prises.has(cle)) continue;
      const n = parCompte.get(d.uid) || 0;
      if (n >= MAX_PAR_COMPTE) continue;
      parCompte.set(d.uid, n + 1);
      prises.add(cle);
      const { titre, texte } = textesRappel(a, debut, maintenant, palier.cle);
      const reste = debut - maintenant;
      dus.push({
        cle, uid: d.uid, idActivite: a.id, palier: palier.cle, titre, texte, debut,
        // Un rappel n'a plus de sens une fois le palier suivant dû (J-3 → J-1, J-1 → H-2).
        ttl: Math.max(60, Math.floor((palier.cle === "h2" ? reste
          : palier.cle === "j3" ? Math.min(reste - 24 * HEURE, 12 * HEURE)
          : Math.min(reste - 2 * HEURE, 6 * HEURE)) / 1000)),
        urgence: palier.cle === "h2" ? "high" : "normal",
      });
      if (dus.length >= max) return dus;
    }
  }
  return dus;
}

/** `date_at` est un `timestamp` SANS fuseau, stocké en UTC : on compare sans le « Z ». */
function isoNaif(ms) { return new Date(ms).toISOString().slice(0, 23); }

const PAGE = 500;
const PAGES_MAX = 20;
const PAQUET = 100;

/** Toutes les lignes d'une requête, page par page (PostgREST plafonne une réponse). */
async function toutesLesPages(construire) {
  const out = [];
  for (let p = 0; p < PAGES_MAX; p++) {
    const { data, error } = await construire().range(p * PAGE, (p + 1) * PAGE - 1);
    if (error) throw error;
    const l = data || [];
    out.push(...l);
    if (l.length < PAGE) return out;
  }
  return out;
}

const paquets = (l, n) => { const r = []; for (let i = 0; i < l.length; i += n) r.push(l.slice(i, i + n)); return r; };

/**
 * L'enveloppe : lit, décide (rappelsDus), MARQUE puis envoie. Les dépendances
 * sont injectées (`admin` = client service_role, `envoyer` = web-push) pour
 * qu'un banc Node l'exerce avec un faux PostgREST.
 * Lève sur une lecture ou une marque refusée : rien n'est envoyé sans marque.
 * Les lectures sont TRIÉES (le plus proche d'abord) et PAGINÉES : une limite
 * plate laissait des activités au hasard hors du tour, indéfiniment.
 */
export async function envoyerRappels(admin, envoyer, maintenant = Date.now(), secret = "", accuse = null) {
  const activites = await toutesLesPages(() => admin.from("events")
    .select("id,title,city,date_at,status,author_id,created_at")
    .gte("date_at", isoNaif(maintenant)).lte("date_at", isoNaif(maintenant + 72 * HEURE + 60e3))
    .neq("status", "cancelled").order("date_at", { ascending: true }).order("id", { ascending: true }));
  if (!activites.length) return { activites: 0, dus: 0, envoyes: 0 };

  const participants = [];
  for (const ids of paquets(activites.map((a) => a.id), PAQUET)) {
    participants.push(...await toutesLesPages(() => admin.from("event_attendees")
      .select("event_id,user_id,rsvp,created_at").in("event_id", ids).in("rsvp", RSVP_RAPPELES)
      .order("event_id", { ascending: true }).order("user_id", { ascending: true })));
  }

  // Les marques ne sont lues QUE pour les destinataires possibles de ce tour :
  // le volume suit les inscrits des prochaines 24 h, jamais l'historique.
  const candidats = rappelsDus({ maintenant, activites, participants, dejaEnvoyes: [], max: Infinity });
  if (!candidats.length) return { activites: activites.length, dus: 0, envoyes: 0 };
  const dejaEnvoyes = new Set();
  for (const uids of paquets([...new Set(candidats.map((r) => marqueUid(r.uid)))], PAQUET)) {
    const marques = await toutesLesPages(() => admin.from("analytics_events")
      .select("properties").eq("event", MARQUE_EVENEMENT).in("user_id", uids)
      .gte("created_at", new Date(maintenant - 3 * 864e5).toISOString()).order("id", { ascending: true }));
    for (const m of marques) {
      if (!m || !m.properties || !m.properties.cle) continue;
      const dep = m.properties.depart;
      dejaEnvoyes.add(dep == null ? m.properties.cle : m.properties.cle + "|" + dep);
    }
  }

  const dus = rappelsDus({ maintenant, activites, participants, dejaEnvoyes });
  if (!dus.length) return { activites: activites.length, dus: 0, envoyes: 0 };

  // ③ La marque AVANT l'envoi, et UNE FOIS : chaque marque porte l'identifiant
  // déterministe de sa clé ET DU DÉPART, posé en « ON CONFLICT DO NOTHING », et
  // seules les marques ÉCRITES PAR CE TOUR partent. La lecture ci-dessus ne
  // suffisait pas : deux tours concurrents la faisaient tous deux avant d'écrire
  // — un rappel J-1 envoyé deux fois au même compte le 30/10 (marques à 30 ms
  // d'écart). Le départ est dans l'identifiant parce que la clé primaire vit
  // 13 mois et la lecture 3 jours : sans lui, une activité REPORTÉE ne recevait
  // plus jamais son rappel (revue adversariale du 2026-11-06). Deux tours
  // concurrents lisent le même départ : la déduplication reste entière.
  // Refusée (ou secret serveur absent : `idGeste` lève) → on lève et RIEN ne part.
  const lignes = await Promise.all(dus.map(async (r) => ({
    id: await idGeste(`rappel:${r.cle}:${r.debut}`, secret),
    user_id: marqueUid(r.uid), event: MARQUE_EVENEMENT, properties: { cle: r.cle, palier: r.palier, depart: r.debut },
  })));
  const { data: posees, error: e4 } = await admin.from("analytics_events")
    .upsert(lignes, { onConflict: "id", ignoreDuplicates: true }).select("id");
  if (e4) throw e4;
  const ecrites = new Set((posees || []).map((x) => x && x.id));
  const aEnvoyer = dus.filter((_r, i) => ecrites.has(lignes[i].id));
  const dejaPris = dus.length - aEnvoyer.length;
  if (!aEnvoyer.length) return { activites: activites.length, dus: 0, envoyes: 0, dejaPris };

  let envoyes = 0, sansAppareil = 0;
  const morts = [];
  const parCompte = new Map();
  for (const uids of paquets([...new Set(aEnvoyer.map((r) => r.uid))], PAQUET)) {
    const { data: abonnements, error: e5 } = await admin.from("push_subscriptions")
      .select("endpoint,user_id,subscription").in("user_id", uids);
    if (e5) throw e5;
    for (const s of abonnements || []) {
      const l = parCompte.get(s.user_id) || [];
      l.push(s);
      parCompte.set(s.user_id, l);
    }
  }
  // L'accusé de réception (2026-11-06, _shared/reception.js) : un pid ALÉATOIRE
  // par rappel, partagé par les appareils du destinataire ; noté après l'envoi
  // pour les seuls rappels qu'un service de notification a acceptés.
  const pidsAcceptes = [];
  await Promise.all(aEnvoyer.map(async (r) => {
    const subs = parCompte.get(r.uid) || [];
    if (!subs.length) { sansAppareil++; return; }
    const pid = accuse ? pidNeuf() : null;
    const charge = JSON.stringify(avecAccuse({ type: "rappel", titre: r.titre, texte: r.texte, eventId: r.idActivite }, pid, accuse));
    let accepte = false;
    await Promise.all(subs.map(async (s) => {
      // Borné : un abonnement qui ne répond pas ne fige plus le tour de veille (audit 2026-11-06).
      try { await envoyerPushBorne(envoyer, s.subscription, charge, { TTL: r.ttl, urgency: r.urgence }); envoyes++; if (!estApns(s.subscription)) accepte = true; }
      catch (e) {
        const c = e && e.statusCode;
        if (c === 404 || c === 410) morts.push(s.endpoint);
      }
    }));
    if (pid && accepte) pidsAcceptes.push(pid);
  }));
  // La note d'envoi ne casse jamais un tour : les rappels sont partis.
  if (pidsAcceptes.length) {
    try {
      const { error: e6 } = await admin.from("analytics_events").insert({ user_id: MARQUE_UID, event: EVT_ENVOI, properties: { genre: "rappel", pids: pidsAcceptes, acceptes: envoyes } });
      if (e6) console.warn("rappels : note d'envoi refusée " + String(e6.code || ""));
    } catch (_e) { console.warn("rappels : note d'envoi injoignable"); }
  }
  // Un abonnement expiré (404/410) se retire, comme notify-call et la veille le font.
  if (morts.length) { try { await admin.from("push_subscriptions").delete().in("endpoint", morts); } catch (_e) { /* au tour suivant */ } }
  return { activites: activites.length, dus: aEnvoyer.length, envoyes, sansAppareil, expires: morts.length, dejaPris };
}
