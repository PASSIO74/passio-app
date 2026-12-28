// ═════════════════════════════════════════════════
// PASSIO · POUSSER DES LIGNES DE CLOCHE (2026-12-28)
//
// Une ligne `notifications` est écrite ; reste à faire sonner le téléphone. Deux gestes :
//   · `pousserLignes`    : des lignes dont la preuve est faite (`_shared/evenements.js`) ;
//   · `pousserEnAttente` : le RATTRAPAGE. Des lignes que personne n'a poussées — celles
//     que la base écrit sans qu'aucun écran ne le sache (place libérée, participation
//     refusée, activité supprimée, publication masquée), et celles dont l'appel du
//     téléphone s'est perdu (réseau coupé juste après l'écriture). La veille le lance
//     toutes les 5 minutes ; `notify-call` le lance tout de suite pour UNE activité.
//
// Rien ici ne décide QUI peut être prévenu : `autoriserLigne` (_shared/lien-metier.js)
// rejoue la même preuve que l'envoi direct, `reserverPush` garantit une push au plus par
// ligne et tient les budgets (par personne, par couple). Un essai de trop ne double rien.
// ═════════════════════════════════════════════════

import { activiteDePush, autoriserLigne, ligneDeNotification, reserverPush } from "./lien-metier.js";
import { pousserAppareils } from "./appels.js";
import { endpointPushSur, envoyerPushBorne, MAX_ABONNEMENTS_LUS } from "./push-sur.js";
import { TTL_NOTIFS_MS } from "./reception.js";

/** L'emoji d'une alerte partie du serveur — les mêmes que la cloche (`_notifEmoji`, app-08n). */
const EMOJIS = Object.freeze({
  comment: "💬", follow: "➕", follow_request: "🔒", message: "✉️", mention: "📣",
  event_join: "🤝", event_comment: "💬", event_update: "📝", event_cancelled: "🚫", event_invite: "💌",
  event_feedback: "⭐", live_video: "🔴", moderation: "🛡️",
  repost: "🔁", repost_story: "🔁", event_share: "🔁", story_comment: "💬", event_leave: "👋", group_add: "👥",
  message_reaction: "😊", comment_pin: "📌", poll_vote: "📊",
  new_post: "🆕", new_reel: "🎬", new_story: "✨", event_new: "📍",
});
export const emojiDePush = (kind) => (Object.hasOwn(EMOJIS, String(kind || "")) ? EMOJIS[kind] : "🔔");

// Huit à la fois : un appareil lent ne fige pas la file (même borne que la diffusion de `notify-call`).
const EN_PARALLELE = 8;
async function chacune(liste, geste) {
  const file = liste.slice();
  const ouvrier = async () => { for (let l = file.shift(); l; l = file.shift()) await geste(l); };
  await Promise.all(Array.from({ length: Math.min(EN_PARALLELE, file.length) }, ouvrier));
}

/**
 * Pousse des lignes déjà autorisées : `{ id, user_id, from_id, kind, refId, texte }`.
 * Ne lève jamais : une ligne qui échoue n'empêche pas les autres. Rend le nombre d'envois acceptés.
 */
export async function pousserLignes({ admin, envoyer, accuse = null, lignes = [] }) {
  let envoyees = 0;
  const morts = [];
  await chacune(lignes, async (l) => {
    try {
      // La réservation D'ABORD, comme l'envoi direct : une ligne se juge une fois, appareil ou non.
      if (!(await reserverPush(admin, l.id, l.user_id, 30, Date.now(), l.from_id || null, { exigerReservation: true, genre: l.kind }))) return;
      const lus = await admin.from("push_subscriptions").select("endpoint, subscription").eq("user_id", l.user_id).limit(MAX_ABONNEMENTS_LUS);
      const abonnements = ((lus && lus.data) || []).filter((a) => endpointPushSur(a.subscription));
      if (!abonnements.length) return;
      const activite = activiteDePush(l.kind, l.refId);
      const r = await pousserAppareils({
        admin, abonnements, accuse,
        envoyer: (sub, corps, options) => envoyerPushBorne(envoyer, sub, corps, options),
        charge: { type: "notif", text: l.texte, emoji: emojiDePush(l.kind), kind: l.kind, ...(activite ? { eventId: activite } : {}) },
        options: { TTL: TTL_NOTIFS_MS / 1000, urgency: "normal" },
      });
      envoyees += r.sent;
      morts.push(...r.morts);
    } catch (_e) { /* la ligne reste dans la cloche */ }
  });
  if (morts.length) { try { await admin.from("push_subscriptions").delete().in("endpoint", morts); } catch (_e) { /* */ } }
  return envoyees;
}

/** Laissé à l'envoi direct pour faire son travail avant que la veille ne regarde. */
export const AGE_MIN_MS = 90_000;
/** Au-delà, une alerte n'a plus de sens : elle reste dans la cloche. Borne aussi la mise en service — rien de plus ancien ne sonne. */
export const FENETRE_RATTRAPAGE_MS = 45 * 60_000;
export const MAX_RATTRAPAGE = 100;
const RE_COMPTE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Un blocage, dans un sens ou l'autre. Une lecture en erreur COMPTE comme un blocage (comme `notify-call`). */
async function bloques(admin, a, b) {
  const [x, y] = await Promise.all([
    admin.from("blocks").select("blocker_id").eq("blocker_id", a).eq("blocked_id", b).limit(1),
    admin.from("blocks").select("blocker_id").eq("blocker_id", b).eq("blocked_id", a).limit(1),
  ]);
  return !x || !!x.error || !y || !!y.error || !!(x.data || []).length || !!(y.data || []).length;
}

/**
 * Les lignes en attente de push. `ref` : seulement les avis que la BASE vient d'écrire pour cette
 * référence (origine serveur), sans délai — l'app le demande après un refus, un retrait, un départ,
 * une suppression. Sans `ref` : tout ce qui a plus de 90 s et moins de 45 min, et n'a pas été lu.
 * Les confirmations d'inscription ont leur file (`_shared/confirmations.js`).
 */
export async function pousserEnAttente(admin, envoyer, accuse, { ref = null, maintenant = Date.now() } = {}) {
  let q = admin.from("notifications").select("*").is("push_le", null).eq("seen", false)
    .neq("kind", "like").neq("kind", "reaction").neq("kind", "event_accepted")
    .gte("created_at", new Date(maintenant - FENETRE_RATTRAPAGE_MS).toISOString());
  q = ref ? q.eq("ref_id", String(ref)).eq("origine", "serveur") : q.lte("created_at", new Date(maintenant - AGE_MIN_MS).toISOString());
  const { data, error } = await q.order("created_at", { ascending: true }).limit(MAX_RATTRAPAGE);
  if (error) throw new Error("lecture des notifications en attente indisponible");
  const pretes = [];
  await chacune(data || [], async (l) => {
    if (!RE_COMPTE.test(String(l.user_id || ""))) return;
    const de = l.from_id ? String(l.from_id) : "";
    if (de && de !== l.user_id && await bloques(admin, de, l.user_id)) return;
    const d = await autoriserLigne(admin, ligneDeNotification(l), de, l.user_id, maintenant, FENETRE_RATTRAPAGE_MS + AGE_MIN_MS);
    if (d.ok) pretes.push({ id: l.id, user_id: l.user_id, from_id: de && de !== l.user_id ? de : null, kind: d.kind, refId: d.refId, texte: d.texte });
  });
  return { vues: (data || []).length, envoyees: await pousserLignes({ admin, envoyer, accuse, lignes: pretes }) };
}
