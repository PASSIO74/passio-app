// ═════════════════════════════════════════════════
// PASSIO · CE QUI ARRIVE DANS L'APP ET QUE PERSONNE N'APPRENAIT (2026-12-28)
//
// Demande de Benjamin : « une notification pour tout ce qui se passe dans l'app ». Treize
// gestes n'écrivaient AUCUNE ligne : une publication republiée, une story commentée, une
// réaction à un message, un ajout à un groupe, une désinscription, une mention dans une
// réponse… Le navigateur ne peut pas les écrire (`genres_reserves_au_serveur` lui refuse
// tout genre neuf, et c'est voulu : une ligne écrite par un compte ne prouve rien).
//
// LE CONTRAT. `notify-call` reçoit `{ type: "evenement", genre, refId, cibles? }`. L'app ne
// dit que « il vient de se passer CECI, à CETTE référence » : ni destinataire libre, ni texte.
//   ① le FAIT est relu en base (service_role), et il est celui de l'APPELANT ;
//   ② les destinataires se déduisent du fait — jamais du corps. `cibles` ne fait que
//      RESTREINDRE (les membres ajoutés à l'instant, les personnes nommées), et chaque
//      cible repasse la preuve ;
//   ③ chacun peut OUVRIR ce qu'on lui annonce : compte privé, « amis proches », activité
//      privée. Blocage dans un sens ou l'autre, compte en suppression : écarté ;
//   ④ l'identifiant de la ligne est DÉTERMINISTE (`n_pi_ev_` + empreinte du fait et du
//      destinataire) : un rejeu n'écrit rien, donc ne sonne pas une seconde fois ;
//   ⑤ la réponse est TOUJOURS la même : elle ne dit ni qui a été prévenu, ni pourquoi non.
// Une lecture en erreur vaut refus : une alerte manquée plutôt qu'une alerte inventée.
//
// ⚠️ LA BASE TIENT LE DÉBIT : `trg_rate_limit` borne l'émetteur à 60 lignes par minute,
// service_role compris. Une annonce à ses abonnés en écrit donc MAX_ABONNES au plus —
// au-delà, il faudra que la base diffuse elle-même (comme `prevenir_inscrits_activite`).
//
// Coupure : le secret `PASSIO_EVENEMENTS_PUSH=0` (notify-call) — rien ne s'écrit plus.
// ═════════════════════════════════════════════════

import { auteurDuCommentaire, identiteAppelant, membreEnSourdine, mentionne, textePush } from "./lien-metier.js";
import { pousserEnAttente, pousserLignes } from "./envoi-lignes.js";

export const MAX_ABONNES = 40;
export const MAX_CIBLES = 50;
/** Une seule annonce de story par tranche : dix photos d'affilée ne sonnent pas dix fois. */
export const TRANCHE_STORIES_MS = 3 * 3600e3;
const FAIT_RECENT_MS = 10 * 60_000;
// `created_at` d'une publication vient de l'appareil : une publication restée en file hors ligne
// arrive en retard, et une horloge de téléphone avance (même borne que `notifier_mentions`).
const JOURNEE_MS = 24 * 3600e3;

const RE_COMPTE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const RE_REF = /^[A-Za-z0-9_.:-]{1,200}$/;

class Refus extends Error {}
const instant = (v) => (typeof v === "string" ? Date.parse(/(?:[zZ]|[+-]\d\d:?\d\d)$/.test(v) ? v : v.replace(" ", "T") + "Z") : NaN);
const depuisPeu = (v, maintenant, duree) => { const t = instant(v); return Number.isFinite(t) && Math.abs(maintenant - t) <= duree; };

/** L'échappement de la base (`passio_echapper_html`) : la cloche affiche ce texte tel quel, `<b>` nu compris. */
export const echapper = (s) => String(s == null ? "" : s)
  .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
const titre = (ev) => { const t = Array.from(String((ev && ev.title) || "").trim()).slice(0, 60).join(""); return t ? "<b>" + echapper(t) + "</b>" : ""; };

/** L'identifiant d'une ligne : le fait et son destinataire, rien d'autre. */
export async function identifiantEvenement(parties) {
  const octets = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(parties.map(String).join("|"))));
  return "n_pi_ev_" + Array.from(octets.slice(0, 12), (o) => o.toString(16).padStart(2, "0")).join("");
}

async function plusieurs(requete, quoi) {
  const r = await requete;
  if (!r || r.error) throw new Refus("lecture " + quoi);
  return r.data || [];
}
async function une(admin, table, filtres, ordre) {
  let q = admin.from(table).select("*");
  for (const [col, v] of filtres) q = q.eq(col, v);
  if (ordre) q = q.order(ordre, { ascending: false });
  return (await plusieurs(q.limit(1), table))[0] || null;
}

const organisateur = (ev) => (ev ? ev.organizer_id || ev.author_id || null : null);
const organise = (ev, uid) => !!ev && !!uid && (ev.author_id === uid || ev.organizer_id === uid || (Array.isArray(ev.co_organizers) && ev.co_organizers.includes(uid)));
async function suit(admin, de, vers) {
  const l = await une(admin, "follows", [["follower_id", de], ["following_id", vers]]);
  return !!l && (l.status == null || l.status === "accepted");
}
/** Les publications d'un compte PRIVÉ ne se lisent que par ses abonnés acceptés (policy de `posts` et de `stories`). */
async function litLeCompte(admin, lecteur, auteur) {
  if (lecteur === auteur) return true;
  const p = await une(admin, "profiles", [["id", auteur]]);
  return !!p && (p.is_private !== true || await suit(admin, lecteur, auteur));
}
/** Une activité PRIVÉE ne se lit que par son organisation, ses invités et ses inscrits (`activite_privee_fermee_pour_moi`). */
async function litLActivite(admin, lecteur, ev) {
  if (ev.visibilite !== "privee" || organise(ev, lecteur)) return true;
  return !!(await une(admin, "event_invites", [["event_id", ev.id], ["user_id", lecteur]]))
    || !!(await une(admin, "event_attendees", [["event_id", ev.id], ["user_id", lecteur]]));
}
/** Mes abonnés ACCEPTÉS, les plus récents d'abord. Ils ont demandé à me lire : c'est à eux que s'adresse une annonce. */
async function abonnes(admin, uid) {
  return (await plusieurs(admin.from("follows").select("follower_id").eq("following_id", uid).eq("status", "accepted")
    .order("created_at", { ascending: false }).limit(200), "follows")).map((l) => l.follower_id);
}
/** L'activité que porte une publication partagée (`activite_de_partage`, en base). */
function activitePartagee(donnees) {
  const t = typeof donnees === "string" ? donnees : donnees && typeof donnees === "object" ? JSON.stringify(donnees) : "";
  if (!/"kind"\s*:\s*"event"/.test(t)) return null;
  const m = /"id"\s*:\s*"([^"\\]{1,200})"/.exec(t);
  return m ? m[1] : null;
}

// ─── Les faits. Chacun rend des annonces { to, kind, ref, corps, cle, anonyme? } ─────────────
// `corps` suit le nom de l'émetteur dans la cloche ; la push, elle, prend le GABARIT du genre.

/** Une publication, une bobine — ou la republication de celle d'un autre. */
async function publication({ admin, de, ref, maintenant }) {
  const post = await une(admin, "posts", [["id", ref], ["author_id", de]]);
  if (!post || !depuisPeu(post.created_at, maintenant, JOURNEE_MS)) return [];
  if (post.shared_from_post_id) {
    const original = await une(admin, "posts", [["id", post.shared_from_post_id]]);
    if (!original || original.author_id === de || !(await litLeCompte(admin, original.author_id, de))) return [];
    return [{ to: original.author_id, kind: "repost", ref: original.id, corps: original.is_reel === true ? "a republié ta bobine" : "a republié ta publication", cle: ["repost", post.id] }];
  }
  const annonces = [];
  const idActivite = activitePartagee(post.shared_data) || post.event_id || null;
  if (idActivite) {
    const ev = await une(admin, "events", [["id", idActivite]]);
    const orga = organisateur(ev);
    // L'annonce d'une activité par son organisation est dite par `activite` ; une activité
    // PRIVÉE ne s'annonce qu'à qui l'organise.
    if (!ev || organise(ev, de)) return [];
    // Mon compte est privé et l'organisation ne le suit pas : elle ne peut pas lire ce partage, on ne le lui dit pas.
    if (orga && await litLeCompte(admin, orga, de)) annonces.push({ to: orga, kind: "event_share", ref: ev.id, corps: "a partagé ton activité" + (titre(ev) ? " " + titre(ev) : ""), cle: ["event_share", post.id] });
    if (ev.visibilite === "privee") return annonces;
  }
  let lecteurs = (await abonnes(admin, de)).filter((id) => !annonces.some((a) => a.to === id));
  // Une personne NOMMÉE dans la publication reçoit sa mention (`notifier_mentions`) : pas deux alertes pour une.
  const texte = String(post.content || "");
  if (lecteurs.length && texte.includes("@")) {
    const noms = await plusieurs(admin.from("profiles").select("id, username").in("id", lecteurs), "profiles");
    const nommes = new Set(noms.filter((p) => mentionne(texte, String(p.username || "").trim())).map((p) => p.id));
    lecteurs = lecteurs.filter((id) => !nommes.has(id));
  }
  const bobine = post.is_reel === true;
  for (const to of lecteurs) annonces.push({ to, kind: bobine ? "new_reel" : "new_post", ref: post.id, corps: bobine ? "a publié une bobine" : "vient de publier", cle: ["new_post", post.id] });
  return annonces;
}

/** Une story, à ceux qui peuvent la voir ; et l'auteur d'une publication qu'elle montre. */
async function story({ admin, de, ref, maintenant }) {
  const s = await une(admin, "stories", [["id", ref], ["author_id", de]]);
  if (!s || !depuisPeu(s.created_at, maintenant, JOURNEE_MS)) return [];
  let lecteurs = await abonnes(admin, de);
  if (s.audience === "proches") {
    const proches = (await plusieurs(admin.from("amis_proches").select("ami_id").eq("owner_id", de).limit(200), "amis_proches")).map((l) => l.ami_id);
    const moi = await une(admin, "profiles", [["id", de]]);
    // Compte privé : la liste ne suffit pas, il faut encore en être abonné (`story_proches_autorise`).
    lecteurs = !moi || moi.is_private === true ? proches.filter((id) => lecteurs.includes(id)) : proches;
  } else if (s.audience != null && s.audience !== "tous") return [];
  const annonces = [];
  const citees = [...new Set((Array.isArray(s.overlays) ? s.overlays : []).filter((o) => o && o.type === "publication" && typeof o.pid === "string" && RE_REF.test(o.pid)).map((o) => o.pid))].slice(0, 3);
  for (const pid of citees) {
    const p = await une(admin, "posts", [["id", pid]]);
    if (!p || p.author_id === de) continue;
    if (s.audience === "proches" ? !lecteurs.includes(p.author_id) : !(await litLeCompte(admin, p.author_id, de))) continue;
    annonces.push({ to: p.author_id, kind: "repost_story", ref: p.id, corps: "a partagé ta publication en story", cle: ["repost_story", s.id, p.id] });
  }
  const tranche = Math.floor(maintenant / TRANCHE_STORIES_MS);
  for (const to of lecteurs) if (!annonces.some((a) => a.to === to)) annonces.push({ to, kind: "new_story", ref: s.id, corps: "a publié une story", cle: ["new_story", de, tranche] });
  return annonces;
}

/** Une activité PUBLIQUE à venir, une fois par série. */
async function activite({ admin, de, ref, maintenant }) {
  const ev = await une(admin, "events", [["id", ref]]);
  if (!ev || !(ev.author_id === de || ev.organizer_id === de) || ev.visibilite === "privee") return [];
  if ((ev.status != null && ev.status !== "active") || !depuisPeu(ev.created_at, maintenant, JOURNEE_MS)) return [];
  if (ev.date_at && !(instant(ev.date_at) > maintenant)) return [];
  return (await abonnes(admin, de)).map((to) => ({ to, kind: "event_new", ref: ev.id, corps: "propose une nouvelle activité" + (titre(ev) ? " : " + titre(ev) : ""), cle: ["event_new", ev.series_id || ev.id] }));
}

async function commentaireDeStory({ admin, de, ref, maintenant }) {
  const c = await une(admin, "story_comments", [["id", ref], ["author_id", de]]);
  if (!c || !depuisPeu(c.created_at, maintenant, FAIT_RECENT_MS)) return [];
  const s = await une(admin, "stories", [["id", c.story_id]]);
  return s && s.author_id !== de ? [{ to: s.author_id, kind: "story_comment", ref: s.id, corps: "a commenté ta story", cle: ["story_comment", c.id] }] : [];
}

/**
 * Une RÉPONSE à un commentaire. L'auteur du commentaire visé est prévenu par le chemin
 * d'origine (« a répondu à ton commentaire ») ; ici, qui tient le fil, et qui est NOMMÉ —
 * `notifier_mentions` exige un commentaire de premier niveau et refusait toute réponse.
 */
async function reponse({ admin, de, ref, cibles, maintenant }) {
  const r = await une(admin, "comment_interactions", [["id", ref], ["user_id", de], ["kind", "reply"]]);
  if (!r || !r.post_id || !depuisPeu(r.created_at, maintenant, FAIT_RECENT_MS)) return [];
  const vise = await auteurDuCommentaire(admin, r.comment_id, r.post_id);
  if (vise.erreur) throw new Refus("lecture du commentaire visé");
  const post = await une(admin, "posts", [["id", r.post_id]]);
  const ev = post ? null : await une(admin, "events", [["id", r.post_id]]);
  const tenant = post ? post.author_id : organisateur(ev);
  if (!tenant) return [];
  const annonces = [];
  const lieu = ev ? "la discussion de " + (titre(ev) || "ton activité") : "";
  if (tenant !== de && tenant !== vise.id) {
    annonces.push({ to: tenant, kind: ev ? "event_comment" : "comment", ref: r.post_id, corps: ev ? "a répondu dans " + lieu : "a répondu à un commentaire sous ta publication", cle: ["reponse", r.id] });
  }
  const texte = String(r.payload || "");
  const nommables = texte.includes("@") ? cibles.filter((id) => id !== tenant && id !== vise.id).slice(0, 20) : [];
  if (nommables.length) {
    for (const p of await plusieurs(admin.from("profiles").select("id, username").in("id", nommables), "profiles")) {
      if (!mentionne(texte, String(p.username || "").trim())) continue;
      if (!(post ? await litLeCompte(admin, p.id, post.author_id) : await litLActivite(admin, p.id, ev))) continue;
      annonces.push({ to: p.id, kind: "mention", ref: r.post_id, corps: ev ? "t'a mentionné dans " + lieu : "t'a mentionné dans un commentaire", cle: ["mention_reponse", r.id] });
    }
  }
  return annonces;
}

/**
 * Quelqu'un ne vient plus. La preuve du départ est la DEMANDE qu'il avait faite (la ligne
 * `event_join`, écrite par la base) et l'absence d'un « je viens » aujourd'hui.
 */
async function depart({ admin, de, ref, maintenant }) {
  const demande = await une(admin, "notifications", [["from_id", de], ["ref_id", ref], ["kind", "event_join"]], "created_at");
  if (!demande) return [];
  const ev = await une(admin, "events", [["id", ref]]);
  if (!ev || ev.status === "cancelled" || !organise(ev, demande.user_id)) return [];
  if (ev.date_at && !(instant(ev.date_at) > maintenant)) return [];
  const place = await une(admin, "event_attendees", [["event_id", ref], ["user_id", de]]);
  if (place && (place.rsvp == null || place.rsvp === "going")) return [];
  return [{ to: demande.user_id, kind: "event_leave", ref: ev.id, corps: "s'est désinscrit·e de " + (titre(ev) || "ton activité"), cle: ["event_leave", demande.id] }];
}

/** Des membres ajoutés à un groupe PAR SON CRÉATEUR (la policy de `conv_members`). Le nom du groupe est un texte libre : il ne part pas. */
async function groupe({ admin, de, ref, cibles }) {
  if (ref.startsWith("evgrp_") || !cibles.length) return [];   // la discussion d'une activité se rejoint, on n'y est pas ajouté
  const c = await une(admin, "conversations", [["id", ref]]);
  if (!c || c.is_group !== true || c.created_by !== de) return [];
  const membres = await plusieurs(admin.from("conv_members").select("user_id").eq("conv_id", ref).in("user_id", cibles), "conv_members");
  return membres.map((m) => ({ to: m.user_id, kind: "group_add", ref: c.id, corps: "t'a ajouté·e à un groupe", cle: ["group_add", c.id] }));
}

/** Une réaction à un message : le message de contrôle `{type:"react"}` de l'appelant, et l'auteur du message visé. */
async function reactionDeMessage({ admin, de, ref, maintenant }) {
  const m = await une(admin, "conv_messages", [["id", ref], ["from_id", de]]);
  if (!m || !depuisPeu(m.created_at, maintenant, FAIT_RECENT_MS)) return [];
  let c = null;
  try { c = JSON.parse(m.content); } catch (_e) { return []; }
  if (!c || c.type !== "react" || c.op === "remove" || typeof c.target !== "string" || !RE_REF.test(c.target)) return [];
  const vise = await une(admin, "conv_messages", [["id", c.target], ["conv_id", m.conv_id]]);
  if (!vise || !vise.from_id || vise.from_id === de) return [];
  if (!(await une(admin, "conv_members", [["conv_id", m.conv_id], ["user_id", vise.from_id]]))) return [];
  if (await membreEnSourdine(admin, m.conv_id, vise.from_id)) return [];
  // Une par message et par personne : changer d'emoji, retirer puis remettre ne resonne pas.
  return [{ to: vise.from_id, kind: "message_reaction", ref: m.conv_id, corps: "a réagi à ton message", cle: ["message_reaction", vise.id, de] }];
}

async function epingle({ admin, de, ref, maintenant }) {
  const l = await une(admin, "comment_interactions", [["id", ref], ["user_id", de], ["kind", "pin"]]);
  if (!l || !l.post_id || l.payload === "0" || !depuisPeu(l.created_at, maintenant, FAIT_RECENT_MS)) return [];
  const post = await une(admin, "posts", [["id", l.post_id]]);
  const ev = post ? null : await une(admin, "events", [["id", l.post_id]]);
  if (!(post ? post.author_id === de : organise(ev, de))) return [];   // seul le propriétaire du fil épingle
  const vise = await auteurDuCommentaire(admin, l.comment_id, l.post_id);
  if (vise.erreur) throw new Refus("lecture du commentaire épinglé");
  return vise.id && vise.id !== de ? [{ to: vise.id, kind: "comment_pin", ref: l.post_id, corps: "a épinglé ton commentaire", cle: ["comment_pin", l.comment_id] }] : [];
}

/** Un vote à un sondage : SANS dire qui (l'écran n'affiche que les totaux) — la ligne ne porte pas l'émetteur. */
async function vote({ admin, de, ref, maintenant }) {
  for (const [table, colonne, objet] of [["story_sondage_votes", "story_id", "stories"], ["bobine_sondage_votes", "post_id", "posts"]]) {
    const v = await une(admin, table, [[colonne, ref], ["user_id", de]]);
    if (!v || !depuisPeu(v.created_at, maintenant, FAIT_RECENT_MS)) continue;
    const o = await une(admin, objet, [["id", ref]]);
    if (o && o.author_id !== de) return [{ to: o.author_id, kind: "poll_vote", ref: o.id, corps: "Quelqu'un a voté à ton sondage", cle: ["poll_vote", ref, de], anonyme: true }];
  }
  return [];
}

const FAITS = Object.freeze({
  publication, story, activite, story_commentaire: commentaireDeStory, reponse, depart, groupe,
  message_reaction: reactionDeMessage, epingle, vote,
});
/** Les genres admis. `avis` n'écrit rien : il fait sonner ce que la BASE vient d'écrire pour une activité. */
export const GENRES_EVENEMENT = Object.freeze([...Object.keys(FAITS), "avis"]);

/** Qui peut être prévenu par cet émetteur : un vrai compte, sans blocage, qui n'est pas en train d'être supprimé. */
async function admissibles(admin, de, ids) {
  const uniques = [...new Set(ids)].filter((id) => typeof id === "string" && RE_COMPTE.test(id) && id !== de);
  if (!uniques.length) return new Set();
  const [a, b, partis] = await Promise.all([
    plusieurs(admin.from("blocks").select("blocked_id").eq("blocker_id", de).in("blocked_id", uniques), "blocks"),
    plusieurs(admin.from("blocks").select("blocker_id").eq("blocked_id", de).in("blocker_id", uniques), "blocks"),
    // Une seule ligne vers un compte en suppression ferait refuser tout le paquet (`zz_barriere_suppression`).
    plusieurs(admin.from("comptes_en_suppression").select("user_id").in("user_id", uniques).in("statut", ["en_cours", "purgee", "supprimee"]), "comptes_en_suppression"),
  ]);
  const ecartes = new Set([...a.map((l) => l.blocked_id), ...b.map((l) => l.blocker_id), ...partis.map((l) => l.user_id)]);
  return new Set(uniques.filter((id) => !ecartes.has(id)));
}

const PAR_ECRITURE = 10;
/** Écrit les lignes de cloche ; rend SEULEMENT celles qui n'existaient pas (`ignoreDuplicates`). */
async function ecrire(admin, de, annonces) {
  const nom = (await identiteAppelant(admin, de)).name;
  const admis = await admissibles(admin, de, annonces.map((a) => a.to));
  const lignes = [];
  let annoncesAbonnes = 0;
  for (const a of annonces) {
    if (!admis.has(a.to)) continue;
    if (/^new_|^event_new$/.test(a.kind) && ++annoncesAbonnes > MAX_ABONNES) continue;
    lignes.push({
      ligne: {
        id: await identifiantEvenement([...a.cle, a.to]), user_id: a.to, kind: a.kind, from_id: a.anonyme ? null : de, ref_id: a.ref,
        content: a.anonyme ? a.corps : echapper(nom) + " " + a.corps, seen: false,
      },
      push: { user_id: a.to, from_id: a.anonyme ? null : de, kind: a.kind, refId: a.ref, texte: textePush(a.kind, nom) },
    });
  }
  const neuves = [];
  for (let i = 0; i < lignes.length; i += PAR_ECRITURE) {
    const paquet = lignes.slice(i, i + PAR_ECRITURE);
    const r = await admin.from("notifications").upsert(paquet.map((l) => l.ligne), { onConflict: "id", ignoreDuplicates: true }).select("id");
    if (!r || r.error) { console.warn("evenement : ligne refusée " + String((r && r.error && r.error.code) || "")); break; }
    const ecrites = new Set((r.data || []).map((l) => l.id));
    for (const l of paquet) if (ecrites.has(l.ligne.id)) neuves.push({ id: l.ligne.id, ...l.push });
  }
  return neuves;
}

/**
 * Traite un événement de bout en bout. Ne lève jamais et ne rend rien d'exploitable par
 * l'appelant : `{ ok, raison, ecrites, envoyees }` n'est destiné qu'au journal et aux bancs.
 */
export async function traiterEvenement({ admin, de, demande, envoyer, accuse = null, maintenant = Date.now() }) {
  const d = demande && typeof demande === "object" ? demande : {};
  const genre = typeof d.genre === "string" ? d.genre : "";
  const ref = typeof d.refId === "string" ? d.refId : "";
  const refus = (raison) => ({ ok: false, raison, ecrites: 0, envoyees: 0 });
  if (!GENRES_EVENEMENT.includes(genre)) return refus("genre inconnu");
  if (!RE_REF.test(ref)) return refus("référence invalide");
  if (!RE_COMPTE.test(String(de || ""))) return refus("compte invalide");
  const cibles = (Array.isArray(d.cibles) ? d.cibles : []).filter((id) => typeof id === "string" && RE_COMPTE.test(id) && id !== de).slice(0, MAX_CIBLES);
  try {
    if (genre === "avis") return { ok: true, raison: "", ecrites: 0, envoyees: (await pousserEnAttente(admin, envoyer, accuse, { ref, maintenant })).envoyees };
    const annonces = await FAITS[genre]({ admin, de, ref, cibles, maintenant });
    if (!annonces.length) return refus("rien à annoncer");
    const neuves = await ecrire(admin, de, annonces);
    return { ok: true, raison: "", ecrites: neuves.length, envoyees: await pousserLignes({ admin, envoyer, accuse, lignes: neuves }) };
  } catch (e) {
    if (!(e instanceof Refus)) console.warn("evenement : " + ((e && e.name) || "erreur"));
    return refus(e instanceof Refus ? e.message : "exception");
  }
}
