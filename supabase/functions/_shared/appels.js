// ═══════════════════════════════════════════════════════════════════════════
// LES PUSHES DE `notify-call`, ET L'ACCUSÉ DE RÉCEPTION DES APPELS (2026-11-07)
// ET DES NOTIFICATIONS SOCIALES (même jour, voir plus bas : `MESURES`)
//
// LE DÉFAUT. Un appel réveille le destinataire par une push « Appel entrant »
// (sw.js). Le service de notification qui ACCEPTE la push ne prouve pas qu'elle
// s'affiche : appareil éteint, permission retirée, service worker cassé. Les
// alertes du pilote et les rappels d'activité s'accusent depuis le 2026-11-06
// (_shared/reception.js) ; les appels restaient hors mesure (§ 3.5 de
// docs/AUTONOMIE_EXPLOITATION.md : « à échantillonner, leur volume suit
// l'audience »).
//
// LE CHEMIN. `notify-call` passe TOUTES ses pushes par `pousserAppareils` :
//   ① un APPEL tiré au sort (un sur ECHANTILLON_APPELS, `appelMesure`) porte un
//      pid ALÉATOIRE, partagé par les appareils du destinataire, et l'adresse
//      d'accusé (`adresseAccuse`) ; une NOTIFICATION SOCIALE de même, à son taux
//      (une sur ECHANTILLON_NOTIFS, `notifMesuree`) ;
//   ② le service worker accuse APRÈS l'affichage (`accuser(data, "appel")`,
//      `accuser(data, "notif")`), sans contenu ;
//   ③ après l'envoi, si au moins un service de notification a accepté la push,
//      la note `push_envoye` (genre, pids, appareils acceptés ; pour une
//      notification sociale, son genre d'une liste fermée) est écrite sous
//      `systeme:appels` ou `systeme:notifs` et son `{ error }` lu. La note ne
//      retarde ni ne casse la push : elle est partie.
//
// CE QUI NE SORT JAMAIS.
//   · Le pid ne quitte pas cette fonction : `notify-call` ne le rend pas à
//     l'appelant. Le connaître lui permettrait de déposer l'accusé d'un appel qui
//     n'a pas sonné — et de faire passer une livraison en panne pour saine.
//   · Ni l'identifiant d'appel, ni l'appelant, ni son nom, ni son emoji, ni le
//     type d'appel n'entrent dans la note : ils viennent du corps de requête ou
//     de `profiles`, c'est du texte d'autrui. La note ne porte que des pid et des
//     nombres.
//   · Le tirage est fait par le SERVEUR (`tirer`, aléa cryptographique), jamais
//     dérivé de la requête : un appelant ne choisit pas lesquels de ses appels
//     sont jugés.
//   · Pour une notification sociale, de même : ni son texte, ni son émetteur, ni
//     son destinataire ; son genre seulement s'il est de la liste fermée.
//
// LE VOLUME. Une push mesurée coûte une note (`analytics_events`, purgée après
// 8 jours par la tâche `purge_analytics_courte` depuis le 08/11/2026 ; le
// pilotage ne la relit que sur 24 à 48 h, `reception.js`) et un accusé anonyme
// par appareil qui l'affiche (`telemetry_events`, 3 jours). Un appel sur dix :
// chiffré au § 3.7 ; une notification sociale sur vingt : § 3.8. Bornes qui
// tiennent sans ce fichier : le plafond par émetteur de `notify-call` (20/min,
// 200/h) et `trg_rate_limit` (120 notes/min sous chaque auteur ; au-delà la
// note est refusée et le dit, la push part quand même).
//
// Les dépendances sont injectées (`admin` = client service_role, `envoyer` =
// web-push) : `node --test tests/unit/appels.test.mjs` éprouve CE fichier, celui
// que Deno déploie.
// ═══════════════════════════════════════════════════════════════════════════

import { EVT_ENVOI, GENRE_APPEL, UID_APPELS, GENRE_NOTIF, UID_NOTIFS, appelMesure, notifMesuree, avecAccuse, pidNeuf } from "./reception.js";
import { GENRES_PUSH } from "./lien-metier.js";
import { estApns } from "./apple-serveur.js";

// LES NOTIFICATIONS SOCIALES (même jour). Une push « notif » (j'aime, abonnement,
// commentaire, message…) se mesure comme un appel, à SON taux (une sur
// ECHANTILLON_NOTIFS, `notifMesuree`), sous SON auteur (`systeme:notifs`) : un
// pid partagé par les appareils du destinataire, accusé par le service worker
// (`accuser(data, "notif")`), la note après l'envoi. La note porte en plus le
// GENRE de la notification, d'une LISTE FERMÉE (`GENRES_PUSH`, les gabarits de
// lien-metier.js ; « autre » sinon) : il vient de la ligne `notifications` que
// le SERVEUR a relue (`autoriserPushNotif`), et il dit le mélange des pushes
// mesurées — de quoi revoir le taux sur une mesure plutôt qu'une hypothèse
// (« message » couvre aussi les messages de groupe : la ligne porte `message`,
// seul le gabarit dit `message_groupe`). Ni le texte de la notification, ni son
// émetteur, ni son destinataire, ni un genre hors liste n'y entrent jamais.
/** Ce qui se mesure, par type de charge : le genre, l'auteur des notes, le tirage. */
const MESURES = Object.freeze({
  call: Object.freeze({ genre: GENRE_APPEL, auteur: UID_APPELS, mesure: appelMesure }),
  notif: Object.freeze({ genre: GENRE_NOTIF, auteur: UID_NOTIFS, mesure: notifMesuree }),
});
/** Le genre d'une notification sociale pour sa note : une valeur de la liste fermée, sinon « autre ». */
export const genreNoteNotif = (kind) => (typeof kind === "string" && GENRES_PUSH.includes(kind) ? kind : "autre");

/**
 * Pilote : les appels sont COUPÉS (ASTRA-60, 2026-09-16) — l'interrupteur serveur,
 * jumeau du client (`PASSIO_APPELS_ACTIFS`, app-05) : `notify-call` refuse toute
 * push d'appel (503 `appels_desactives`) tant qu'il vaut false. Il vit ICI depuis
 * le 2026-11-07 pour que le pilotage le LISE : sans lui, l'écran disait « 0 appel
 * mesuré » sans dire que c'est parce qu'aucun appel ne part. Une seule source.
 */
export const APPELS_ACTIFS = false;

// ── Identifiants TURN des appels et des lives (2026-11-09) ─────────────────
// Le TURN public « Open Relay » est MORT (`openrelay.metered.ca` résout vers
// 192.0.2.1 / 100::1, mesuré le 2026-11-09) : sans relais, un appel ou un live
// entre deux réseaux à NAT strict (CGNAT 4G, entreprise) échoue. Cloudflare
// Realtime offre 1 000 Go/mois gratuits, mais ses identifiants se FABRIQUENT
// côté serveur avec un jeton secret (`TURN_CF_KEY_ID`, `TURN_CF_API_TOKEN`,
// secrets de la fonction) — d'où ce geste `{ type: "ice" }` de `notify-call`.
// Secrets absents : la fonction rend une liste vide et l'app reste en STUN seul,
// comme avant.
// ⚠️ DURÉE RAMENÉE À 1 H, ET DÉLIVRANCE LIÉE À UN DIRECT OUVERT (audit du
// 2026-11-15). Six heures d'identifiants pour tout compte qui le demandait, sans
// direct ni appel, faisaient du relais un service gratuit aux frais de l'éditeur.
// Désormais : un CONTEXTE (`contexteIce`) que le serveur VÉRIFIE (`iceAutorise`) —
// un direct en cours que l'appelant peut voir (ou dont il est l'auteur), ou un
// appel dont il est partie quand les appels sont allumés — et rien sinon. Le
// client redemande les identifiants aux points de creation de connexion quand
// il reste moins de 30 min ; aucune reconnexion automatique garantie.
export const TTL_ICE_S = 3600;
/** Un direct est « ouvert » si son battement (25 s chez l'hôte) a moins de 2 minutes. */
export const LIVE_VIVANT_MS = 2 * 60 * 1000;
/** Plafond PROPRE aux identifiants, en plus de celui de la fonction : une demande par direct suffit. */
export const PLAFOND_ICE = Object.freeze({ parMinute: 6, parHeure: 30 });
const RE_ID_CONTEXTE = /^[A-Za-z0-9_-]{1,80}$/;

/**
 * Le contexte d'une demande `{ type: "ice" }` : un direct (`liveId`) ou un appel
 * (`callId`), d'une forme sûre — `null` sinon (rien n'est délivré sans contexte).
 * @param {unknown} corps
 * @returns {{ genre: "live" | "appel", id: string } | null}
 */
export function contexteIce(corps) {
  const c = corps && typeof corps === "object" ? corps : {};
  if (typeof c.liveId === "string" && RE_ID_CONTEXTE.test(c.liveId)) return { genre: "live", id: c.liveId };
  if (typeof c.callId === "string" && RE_ID_CONTEXTE.test(c.callId)) return { genre: "appel", id: c.callId };
  return null;
}

/**
 * Le serveur VÉRIFIE le contexte, sous l'identité de l'appelant (`userClient`, son
 * jeton) pour les prédicats des policies, et sous service_role (`admin`) pour l'état
 * du direct. Toute erreur refuse : on préfère un direct en STUN seul à un relais ouvert.
 *   · direct : `peut_voir_live` (auteur, ou spectateur admis : public ou abonné
 *     accepté, sans blocage) ET statut `live` ET battement de moins de LIVE_VIVANT_MS ;
 *   · appel  : appels allumés ET `call_partie_prenante` (la ligne `call_invites`).
 * @param {{ userClient: { rpc: Function }, admin: { from: Function },
 *           contexte: { genre: string, id: string } | null, appelsActifs?: boolean, maintenant?: number }} e
 * @returns {Promise<boolean>}
 */
export async function iceAutorise({ userClient, admin, contexte, appelsActifs = APPELS_ACTIFS, maintenant = Date.now() }) {
  if (!Number.isFinite(maintenant) || !contexte || typeof contexte.id !== "string" || !RE_ID_CONTEXTE.test(contexte.id)) return false;
  try {
    if (contexte.genre === "appel") {
      if (appelsActifs !== true) return false;
      const { data, error } = await userClient.rpc("call_partie_prenante", { _id: contexte.id });
      if (error || data !== true) return false;
      const { data: lignes, error: lecture } = await admin.from("call_invites").select("created_at").eq("id", contexte.id).limit(1);
      const cree = Array.isArray(lignes) && lignes.length === 1 ? Date.parse(lignes[0].created_at) : NaN;
      return !lecture && Number.isFinite(cree) && cree <= maintenant && maintenant - cree <= TTL_ICE_S * 1000;
    }
    if (contexte.genre !== "live") return false;
    const { data: voit, error: e1 } = await userClient.rpc("peut_voir_live", { _id: contexte.id });
    if (e1 || voit !== true) return false;
    const { data: lignes, error: e2 } = await admin.from("video_lives").select("status, last_seen").eq("id", contexte.id).limit(1);
    if (e2 || !Array.isArray(lignes) || !lignes.length) return false;
    const vu = Date.parse(lignes[0].last_seen);
    return lignes[0].status === "live" && Number.isFinite(vu) && vu <= maintenant && maintenant - vu <= LIVE_VIVANT_MS;
  } catch (_e) {
    return false;
  }
}
export const ICE_MAX_SERVEURS = 4;
export const ICE_MAX_URLS = 8;
// Une adresse ICE admise : stun/turn/turns, un hôte, un port facultatif, un
// transport facultatif — rien d'autre ne part vers le navigateur.
const RE_URL_ICE = /^(stun|turns?):[A-Za-z0-9.-]{1,253}(:\d{1,5})?(\?transport=(udp|tcp))?$/;
/**
 * Lit la réponse de `…/credentials/generate-ice-servers` et rend une liste d'ICE
 * servers SÛRE à passer à `RTCPeerConnection`, ou [] si la forme ne tient pas.
 * Le port 53 est écarté : Cloudflare prévient qu'il expire souvent dans un
 * navigateur. Identifiants bornés (chaînes, 512 caractères au plus).
 * @param {unknown} reponse
 * @returns {Array<{ urls: string[], username?: string, credential?: string }>}
 */
export function serveursIceDepuisCloudflare(reponse) {
  const brut = reponse && typeof reponse === "object" && Array.isArray(reponse.iceServers) ? reponse.iceServers : [];
  const sortie = [];
  for (const s of brut.slice(0, ICE_MAX_SERVEURS)) {
    if (!s || typeof s !== "object") continue;
    const liste = (Array.isArray(s.urls) ? s.urls : [s.urls]).filter((u) => typeof u === "string");
    const urls = liste.filter((u) => RE_URL_ICE.test(u) && !/:53(\?|$)/.test(u)).slice(0, ICE_MAX_URLS);
    if (!urls.length) continue;
    const relais = urls.some((u) => u.startsWith("turn"));
    if (relais) {
      if (typeof s.username !== "string" || typeof s.credential !== "string") continue;
      if (!s.username || !s.credential || s.username.length > 512 || s.credential.length > 512) continue;
      sortie.push({ urls, username: s.username, credential: s.credential });
    } else {
      sortie.push({ urls });
    }
  }
  return sortie;
}

/** Un tirage dans [0, 1), du SERVEUR — aléa cryptographique, jamais dérivé de la requête. */
export function tirer() {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return a[0] / 4294967296;
}

/**
 * Pousse `charge` vers chaque abonnement du destinataire.
 * @param {{ admin: { from: (t: string) => any },
 *           envoyer: (subscription: unknown, corps: string, options: unknown) => Promise<unknown>,
 *           abonnements: Array<{ endpoint: string, subscription: unknown }>,
 *           charge: Record<string, unknown>, options: unknown,
 *           accuse?: { u: string, k: string } | null, tirage?: number,
 *           journal?: (m: string) => void }} e
 * @returns {Promise<{ sent: number, morts: string[] }>} — jamais le pid.
 */
export async function pousserAppareils({ admin, envoyer, abonnements = [], charge, options, accuse = null, tirage = tirer(), journal = (m) => console.warn(m) }) {
  // Une charge d'APPEL ou de NOTIFICATION SOCIALE se mesure, chacune à son taux ;
  // tout autre type part sans pid, quelle que soit l'adresse reçue.
  const m = charge && typeof charge.type === "string" && Object.hasOwn(MESURES, charge.type) ? MESURES[charge.type] : null;
  const pid = m && accuse && m.mesure(tirage) ? pidNeuf() : null;
  const corps = JSON.stringify(avecAccuse(charge, pid, accuse));
  let sent = 0, mesurables = 0;
  const morts = [];
  await Promise.all((abonnements || []).map(async (row) => {
    try {
      await envoyer(row.subscription, corps, options);
      sent++;
      // L'iPhone de l'application affiche sans service worker : il n'accuse jamais réception.
      // Compté, il ferait passer chaque push mesurée pour une push perdue.
      if (!estApns(row.subscription)) mesurables++;
    } catch (e) {
      const code = e && e.statusCode;
      if (code === 404 || code === 410) morts.push(row.endpoint);
    }
  }));
  // La note APRÈS l'envoi, et seulement pour une push qu'un service de
  // notification a acceptée : un refus n'est pas une question de réception.
  if (pid && mesurables) {
    const properties = m.genre === GENRE_NOTIF
      ? { genre: GENRE_NOTIF, pids: [pid], acceptes: mesurables, kind: genreNoteNotif(charge.kind) }
      : { genre: GENRE_APPEL, pids: [pid], acceptes: mesurables };
    try {
      const { error } = await admin.from("analytics_events").insert({ user_id: m.auteur, event: EVT_ENVOI, properties });
      if (error) journal("notify-call : note d'envoi refusée " + String(error.code || ""));
    } catch (_e) { journal("notify-call : note d'envoi injoignable"); }
  }
  return { sent, morts };
}
