// ======== UTILS ========
function $(sel, root = document) { return root.querySelector(sel); }
function $$(sel, root = document) { return Array.from(root.querySelectorAll(sel)); }
function uid() { return "x" + Math.random().toString(36).slice(2, 10) + Date.now().toString(36); }

// Parse un timestamp Supabase (REST ou realtime) en millisecondes.
// ⚠️ La prod mélange DEUX types de colonnes : timestamp SANS fuseau
// ("2026-06-26T12:15:10.389", stocké en UTC → il FAUT ajouter "Z") et
// timestamptz ("2026-06-25T16:21:51.387+00:00" → ajouter "Z" donne une
// Invalid Date/NaN : c'était le bug « Invalid Date » sur les réponses de
// commentaires, réactions, CDV…). On n'ajoute "Z" que si la chaîne n'a
// PAS déjà d'indication de fuseau.
function supaTs(s) {
  if (s == null || s === "") return Date.now();
  if (typeof s === "number") return s;
  var str = String(s).replace(" ", "T")
    .replace(/([+\-]\d{2})$/, "$1:00"); // offset court "+00" (realtime) → "+00:00"
  var hasTz = /(Z|[+\-]\d{2}(:?\d{2})?)$/.test(str);
  var t = Date.parse(hasTz ? str : str + "Z");
  if (isNaN(t)) t = Date.parse(str);
  return isNaN(t) ? Date.now() : t;
}

function fmtTime(ts) {
  if (!ts) return "";

  // Normalise (chaîne ISO avec ou sans fuseau, ou ms) en ms via supaTs.
  if (typeof ts === "string") ts = supaTs(ts);
  const d = new Date(ts);

  // ✅ JavaScript gère automatiquement le fuseau horaire!
  // getHours() retourne l'heure locale, pas UTC
  const h = String(d.getHours()).padStart(2, "0");
  const m = String(d.getMinutes()).padStart(2, "0");

  const diff = (Date.now() - ts) / 1000;
  if (diff < 60) return "à l'instant";
  if (diff < 3600) return Math.floor(diff / 60) + " min";
  if (diff < 86400) return `${h}:${m}`;
  if (diff < 2592000) return Math.floor(diff / 86400) + " j";
  return d.toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
}

function fmtDate(ts) {
  return new Date(ts).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" });
}

function fmtEventDate(ts) {
  const d = new Date(ts);
  var h = d.getHours();
  var m = d.getMinutes();
  return {
    day: d.getDate(),
    month: d.toLocaleDateString("fr-FR", { month: "short" }).replace(".", ""),
    time: (h < 10 ? "0" : "") + h + "h" + (m > 0 ? (m < 10 ? "0" : "") + m : ""),
  };
}

// LOT-20 (MSG-C83) : la taille d'un fichier, en français — « moins de 1 Ko »,
// « 240 Ko », « 3,2 Mo » (l'ancien « 0 KB » pour tout petit fichier).
function tailleFichierLisible(octets) {
  var n = Number(octets);
  if (!isFinite(n) || n < 0) return "";
  if (n < 1024) return "moins de 1 Ko";
  if (n < 1024 * 1024) return Math.round(n / 1024) + " Ko";
  return (n / (1024 * 1024)).toFixed(1).replace(".", ",") + " Mo";
}

// Nombre de jours de CALENDRIER entre aujourd'hui et `ts` : 0 = aujourd'hui,
// 1 = demain, négatif = passé. On compare des MINUITS locaux, jamais une durée.
// ⚠️ `Math.ceil((ts - Date.now()) / 86400000)` N'EST PAS CE NOMBRE (2026-11-10) :
// une activité de ce soir, lue le matin, y vaut 1 — la fiche disait « Demain »
// au-dessus de la date du jour, pendant que la carte de la liste (qui compte
// déjà des minuits, `ui-v4a2-cartes.js`) disait « Aujourd'hui » ; et une
// activité de demain soir y vaut 2. `Math.round` absorbe l'heure d'été (un
// jour de 23 ou 25 h). Rend 0 sur une date illisible : jamais NaN à l'écran.
function joursCalendairesAvant(ts, maintenant) {
  // Une CHAÎNE vient de Supabase : elle passe par `supaTs`, jamais par
  // `new Date(chaîne)`, qui lirait une colonne `timestamp` (sans fuseau) en heure
  // locale (règle de CLAUDE.md ; relevé par l'audit du lot 28, aucun appelant ne
  // passait encore de chaîne).
  if (typeof ts === "string") ts = supaTs(ts);
  if (typeof maintenant === "string") maintenant = supaTs(maintenant);
  var a = new Date(ts);
  var b = (maintenant === undefined || maintenant === null) ? new Date() : new Date(maintenant);
  if (isNaN(a.getTime()) || isNaN(b.getTime())) return 0;
  a.setHours(0, 0, 0, 0);
  b.setHours(0, 0, 0, 0);
  return Math.round((a.getTime() - b.getTime()) / 86400000);
}

// Échappe une valeur injectée dans une chaîne JS simple-quotée D'UN ATTRIBUT
// onclick. Contexte double : le parser HTML décode les entités AVANT le parse JS
// — escapeHtml seul transforme ' en &#39; que le HTML re-décode en ' → SyntaxError
// (bouton mort) dès qu'un pseudo contient une apostrophe (« L'ami »). On échappe
// donc l'apostrophe côté JS (\') et le reste côté HTML.
function escapeJsArg(s) {
  return String(s == null ? "" : s)
    .replace(/\\/g, "\\\\")
    .replace(/'/g, "\\'")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/\r|\n/g, " ");
}

// URL sûre pour un attribut src/href : n'accepte que http(s) et data:image
// (bloque javascript: & co), et échappe les quotes pour rester dans l'attribut.
function safeUrlAttr(u) {
  var s = String(u == null ? "" : u).trim();
  if (typeof passioMediaProteges !== "undefined" && passioMediaProteges) s = passioMediaProteges.route(s);
  if (!/^(https?:\/\/|data:image\/|data:audio\/|data:video\/|blob:)/i.test(s)) return "#";
  return escapeHtml(s);
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, m => ({"&":"&amp;","<":"&lt;",">":"&gt;","\"":"&quot;","'":"&#39;"}[m]));
}

// ═══════════════════════════════════════════════════════════════════════════
// PIÈCES JOINTES DE MESSAGERIE — le seau `attachments` est PRIVÉ (2026-09-11)
// ═══════════════════════════════════════════════════════════════════════════
// Mesuré en production : `storage.buckets.attachments.public = true`, donc une
// photo, un fichier ou un vocal de conversation privée restait lisible À VIE par
// son URL exacte via `/object/public/…`, route qui contourne la RLS. La lecture
// passe désormais par une URL SIGNÉE, que seul un MEMBRE de la conversation peut
// obtenir (policy `passio_attachments_read_membre`, 2026-09-08).
//
// ⚠️ DÉPLOYABLE AVANT COMME APRÈS la migration qui ferme le seau : tant que le
// seau est public, l'URL publique ET l'URL signée fonctionnent ; une signature
// qui échoue (hors ligne, SDK absent, non-membre) REPLIE sur l'URL d'origine —
// qui ne rend alors plus rien qu'à un seau public. On ne casse jamais l'affichage
// pour un défaut de signature, on cesse seulement de lire ce qu'on n'a pas le
// droit de lire.
// ⚠️ DEUX FORMES D'URL vivent en base et en IndexedDB : la forme Supabase
// (`…/storage/v1/object/public/attachments/attachments/<conv>/<fichier>`) et la
// forme CDN du 2026-09-11 (`…/media/attachments/attachments/<conv>/<fichier>`).
// `pieceJointeChemin` reconnaît les deux — et `cdnUrl` (app-08) NE réécrit PLUS
// les pièces jointes : un objet privé n'a rien à faire dans un cache public.
// ⚠️ Le nom d'objet est `attachments/<conv>/<fichier>` DANS le seau `attachments`
// (le segment est doublé, depuis toujours) : c'est `(storage.foldername(name))[2]`
// que la policy compare à la conversation. Ne pas « nettoyer » ce doublon.
// ⚠️ UNE URL SIGNÉE EST UN PORTEUR : qui la détient lit l'objet jusqu'à son
// expiration, membre ou non. Une heure, pas sept jours (red team du 2026-09-11) :
// un membre retiré d'une conversation perd l'accès dans l'heure, et le cache de
// session re-signe au repeint suivant — une requête par objet, pas par bulle.
const PJ_SIGNATURE_TTL_S = 3600;
const PJ_SIGNATURE_MARGE_S = 600; // on re-signe 10 min avant l'expiration
const _pjSignees = new Map(); // nom d'objet → { url, exp } — mémoire de session

function pieceJointeChemin(url) {
  if (typeof url !== "string") return null;
  var m = url.match(/\/storage\/v1\/object\/(?:public|sign|authenticated)\/attachments\/([^?#]+)/)
       || url.match(/\/media\/attachments\/([^?#]+)/);
  if (!m) return null;
  try { return decodeURIComponent(m[1]); } catch (e) { return m[1]; }
}

function urlPieceJointeSignee(url) {
  var chemin = pieceJointeChemin(url);
  if (!chemin) return Promise.resolve(url);
  var c = _pjSignees.get(chemin);
  if (c && c.exp > Date.now()) return Promise.resolve(c.url);
  // Le MÊME objet peut être demandé plusieurs fois avant que la première
  // signature ne revienne (une image et son lien dans la même bulle, le fil et le
  // panneau Médias) : on partage la promesse en cours, une signature par objet.
  if (c && c.enCours) return c.enCours;
  var client = (typeof supa !== "undefined") ? supa : null;
  if (!client || !client.storage || typeof client.storage.from !== "function") return Promise.resolve(url);
  var p;
  try { p = client.storage.from("attachments").createSignedUrl(chemin, PJ_SIGNATURE_TTL_S); }
  catch (e) { return Promise.resolve(url); }
  // Un refus (non-membre, hors ligne) est mémorisé UNE minute : sans cela, chaque
  // repeint du fil — donc chaque message entrant — redemanderait une signature
  // que Storage refusera de nouveau.
  var refus = function () { _pjSignees.set(chemin, { url: url, exp: Date.now() + 60 * 1000 }); return url; };
  var enCours = Promise.resolve(p).then(function (r) {
    var u = r && r.data && r.data.signedUrl;
    if (!u || !/^https?:\/\//i.test(u)) return refus();
    _pjSignees.set(chemin, { url: u, exp: Date.now() + (PJ_SIGNATURE_TTL_S - PJ_SIGNATURE_MARGE_S) * 1000 });
    return u;
  }).catch(refus);
  _pjSignees.set(chemin, { enCours: enCours, exp: 0 });
  return enCours;
}

// Au rendu : une pièce jointe porte `data-pj` (et PAS de src, sinon le navigateur
// demanderait une URL qu'un seau privé refuse) ; tout autre média garde `src`.
// `attr` = "src" (img, video) ou "href" (a).
function attrMediaSrc(url, attr) {
  attr = attr || "src";
  if (pieceJointeChemin(url)) return 'data-pj="' + escapeHtml(url) + '"';
  if(attr==="src"&&passioMediaProteges.attributImage(url)==="data-pmp-src")return 'data-pmp-src="'+safeUrlAttr(url)+'"';
  return attr + '="' + safeUrlAttr(url) + '"';
}

// Après CHAQUE `innerHTML` qui peint des messages : pose l'URL signée sur les
// nœuds marqués. Idempotent (l'attribut est consommé).
function signerPiecesJointes(root) {
  var racine = root || document;
  if (!racine || typeof racine.querySelectorAll !== "function") return;
  Array.prototype.forEach.call(racine.querySelectorAll("[data-pj]"), function (el) {
    var brut = el.getAttribute("data-pj");
    el.removeAttribute("data-pj");
    if (!brut) return;
    urlPieceJointeSignee(brut).then(function (u) {
      if (!u || !/^https?:\/\//i.test(u) || !el.isConnected) return;
      if (el.tagName === "A") el.href = u; else el.src = u;
    });
  });
}

// ═══════════════════════════════════════════════════════════════════════════
// ABONNEMENT À UN COMPTE PRIVÉ — sur DEMANDE (2026-09-11)
// ═══════════════════════════════════════════════════════════════════════════
// `follows.status` est tranché par le SERVEUR (`trg_follows_statut`) : 'pending'
// vers un compte privé, 'accepted' sinon. Le client ne connaît que TROIS états
// pour un bouton « Suivre », et cette fonction est la SEULE qui les nomme.
//   · state.user.following        → abonnements ACCEPTÉS (la source « Suivis » du fil)
//   · state.user.followingPending → demandes envoyées, pas encore acceptées
function etatSuivi(uid) {
  var u = (typeof state !== "undefined" && state) ? state.user : null;
  if (!u || !uid) return "aucun";
  if ((u.following || []).indexOf(uid) >= 0) return "suivi";
  if ((u.followingPending || []).indexOf(uid) >= 0) return "attente";
  return "aucun";
}
function libelleBoutonSuivi(uid) {
  // LOT-5 (REC-C02) : un personnage d'exemple ne se suit pas — le bouton le dit.
  if (estPersonneExemple(uid)) return "Exemple";
  var e = etatSuivi(uid);
  return e === "suivi" ? "✓ Suivi" : e === "attente" ? "Demande envoyée" : "Suivre";
}

// ⚠️ UN BOUTON D'ÉTAT DOIT DIRE CE QU'UN TAP VA FAIRE (2026-09-22). Mesuré en
// production sur un compte PRIVÉ (télémétrie du 22/09, 14:01) : tap → POST
// /follows 201, puis DEUX SECONDES plus tard second tap → DELETE /follows 204.
// Les deux écritures partent, le mécanisme est intact — mais la personne, elle,
// venait de DÉTRUIRE sa demande d'abonnement en croyant « réessayer », parce que
// « Demande envoyée » ressemble à un retour à l'état initial et que rien
// n'annonçait qu'un second appui annule. Cette table est la SEULE source de
// l'infobulle et de l'étiquette d'accessibilité des boutons « Suivre », comme
// `libelleBoutonSuivi` l'est des mots : deux tables côte à côte finiraient par
// diverger sur celle qu'on oublie.
// ⚠️ CINQ SURFACES ÉMETTENT UN BOUTON « SUIVRE », et au PREMIER RENDU une demande
// déjà en vol y réapparaissait sans contour ni infobulle — le défaut que ce lot
// ferme, rouvert au rechargement de l'écran. `_peindreBoutonsSuivi` ne les
// rattrape qu'APRÈS un geste. Ceci rend les attributs communs pour les gabarits
// qui peuvent les recevoir tels quels : « Créateurs à suivre » (app-06),
// `#pexCreators` et les suggestions de Rencontrer (app-07).
// ⚠️ DEUX SURFACES NE PEUVENT PAS L'UTILISER, et ce n'est pas un oubli : le
// profil visité (app-04) porte déjà un attribut `style` de gabarit — un second
// serait un doublon d'attribut — et l'overlay d'un live (app-05) peint son état
// d'attente par un `box-shadow`, pas par un contour. Les DEUX lisent en revanche
// `aideBoutonSuivi` et `etatSuivi`, qui restent les autorités communes.
function attrsBoutonSuivi(uid) {
  if (estPersonneExemple(uid)) {
    var aideEx = aideBoutonSuivi(uid);
    return ' disabled aria-disabled="true" data-exemple="1" title="' + escapeHtml(aideEx) + '" aria-label="' + escapeHtml(aideEx) + '"'
         + ' style="color:var(--muted);border-style:dashed;cursor:default;"';
  }
  var e = etatSuivi(uid);
  var aide = aideBoutonSuivi(uid);
  var styleEtatSuivi = e === "suivi" ? "background:var(--accent);color:#fff;border-color:var(--accent);"
            : e === "attente" ? "color:var(--accent);border-color:var(--accent);" : "";
  return ' title="' + escapeHtml(aide) + '" aria-label="' + escapeHtml(aide) + '"'
       + (e === "attente" ? ' data-suivi-attente="1"' : '')
       + (styleEtatSuivi ? ' style="' + styleEtatSuivi + '"' : '');
}
function aideBoutonSuivi(uid) {
  if (estPersonneExemple(uid)) return "Exemple — profil de démonstration, on ne peut pas le suivre";
  var e = etatSuivi(uid);
  // ⚠️ WCAG 2.5.3 « Label in Name » : l'étiquette CONTIENT le libellé visible,
  // sinon la commande vocale (« clique Suivi ») ne trouve pas le bouton.
  if (e === "attente") return "Demande envoyée — appuie pour l'annuler";
  if (e === "suivi") return "Suivi — appuie pour ne plus suivre ce compte";
  return "Suivre ce compte";
}

// Normalise un texte MULTILIGNE saisi dans un <textarea> (biographie…) — il est
// rendu avec `white-space: pre-line`, donc chaque saut de ligne écrit est un saut
// de ligne affiché. On respecte STRICTEMENT ce que la personne a tapé, à trois
// détails près, invisibles à l'écriture :
//   • CRLF/CR (claviers Windows, collage) → LF, sinon un \r traîne dans la base ;
//   • les espaces en FIN de ligne (invisibles, hérités d'un collage) sont retirés ;
//   • trois sauts de ligne ou plus d'affilée sont ramenés à deux (une ligne vide
//     max) : sans cela, une bio de 200 retours à la ligne étirerait la carte
//     profil — la sienne comme celle qu'on visite — sur des dizaines d'écrans.
// Les lignes vides isolées, elles, sont CONSERVÉES : c'est de la mise en forme.
function normaliserTexteMultiligne(s) {
  return String(s == null ? "" : s)
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/^\s+|\s+$/g, "");
}
window.normaliserTexteMultiligne = normaliserTexteMultiligne;

// Biographie en PARAGRAPHES — le SEUL rendu des deux `.main-profile-bio` (mon
// profil, app-06, et le profil visité, app-04) depuis le 2026-11-14.
// Rapporté par Benjamin (capture de son profil) : « Benjamin ladame⏎⏎Annecy⏎⏎
// 37 ans » peignait deux lignes BLANCHES de 19,5 px chacune — 98 px pour trois
// lignes de texte, la moitié de l'écart vide. La ligne vide reste de la mise en
// forme (décision du 2026-09-03 : « je dois pouvoir éditer comme j'ai envie ») :
// elle n'est NI retirée de la donnée NI de l'affichage, elle devient un ÉCART
// de paragraphe (6 px, `.bio-sep + .bio-para`) au lieu d'une ligne entière.
// ⚠️ Un saut SIMPLE reste un « \n » dans le nœud texte, rendu par le `pre-line`
// hérité de `.main-profile-bio` : couper chaque ligne en bloc casserait le
// verrou `biographie-multiligne` (le `textContent` doit garder ses « \n »).
// ⚠️ Le séparateur « \n\n » RESTE dans le DOM (`<span hidden>`) : `textContent`
// rend la biographie NORMALISÉE à l'octet près (la sienne l'est déjà à
// l'enregistrement, `saveMainProfile`). Au copier-coller, ce sont les blocs qui
// produisent les sauts de ligne (un nœud `hidden` n'est pas copié).
// ⚠️ Normalisée AUSSI à l'affichage : la bio d'un AUTRE compte n'est jamais
// garantie normalisée (la base en accepte 1 000 caractères) — trois sauts ou
// plus n'étirent plus la carte ; son `textContent` peut donc différer de la base
// (CRLF, espaces de fin). Chaque morceau passe par `escapeHtml`.
function bioEnParagraphesHtml(texte) {
  var t = masquerInterdits(normaliserTexteMultiligne(texte));
  if (!t) return "";
  return t.split(/\n\n/).map(function (p, i) {
    return (i ? '<span class="bio-sep" hidden>\n\n</span>' : "")
      + '<span class="bio-para">' + escapeHtml(p) + '</span>';
  }).join("");
}

// Tronque une chaîne à `max` unités UTF-16 SANS couper une paire de substitution.
// slice(0,max) brut peut laisser un demi-surrogate (high sans low) quand la coupe
// tombe au milieu d'un emoji (😍 = 2 unités, 👨‍👩‍👧 = plusieurs) → caractère « ￿ ».
// On retire ce demi-caractère orphelin en fin de chaîne. Préserve l'intégrité des
// emojis stockés (payloads de commentaires/réactions bornés serveur).
function _truncU16Safe(str, max) {
  var s = String(str == null ? "" : str);
  if (s.length <= max) return s;
  var cut = s.slice(0, max);
  var last = cut.charCodeAt(cut.length - 1);
  // High surrogate seul en fin (0xD800–0xDBFF) → on le retire (sa moitié basse est hors coupe).
  if (last >= 0xD800 && last <= 0xDBFF) cut = cut.slice(0, -1);
  return cut;
}
window._truncU16Safe = _truncU16Safe;

// Compte unifié des commentaires d'un fil (fil / IRL / CDV) : commentaires de
// premier niveau + TOUTES les réponses, mais SANS les réactions emoji/GIF (qui
// ne sont pas des commentaires — elles s'affichent en pastille « 😍 N »). Utilisé
// par toutes les pastilles « 💬 N » pour une cohérence totale entre les surfaces.
function commentThreadCount(comments) {
  // Un post malformé (`comments` objet, chaîne…) ne doit pas faire sauter un
  // rendu entier : voir feed-malformed-post.spec.js.
  var arr = Array.isArray(comments) ? comments : [];
  var n = 0;
  arr.forEach(function(c){
    if (!c) return;
    n++; // le commentaire lui-même
    (c.replies || []).forEach(function(r){
      if (r && r.type !== "emoji_reaction") n++; // les réponses comptent, pas les réactions
    });
  });
  return n;
}
// Nombre de commentaires AFFICHÉ pour une publication — la seule autorité.
// Depuis le 2026-09-21, le fil ne charge que DEUX aperçus par publication et
// reçoit le compte exact (`commentsTotal`, commentaires de premier niveau que
// la RLS montre au lecteur). Le compte affiché est donc :
//   · le total serveur (ou, s'il est plus grand, ce qui est chargé du serveur —
//     un commentaire reçu en direct après le chargement compte aussi),
//   · plus mes commentaires EN ATTENTE d'envoi (`_pending`/`_failed`, posés
//     par la file ou le chemin direct à la création) — jamais une simple ligne
//     sans `fromSupabase` : la liste persistée par l'ancien client (mes
//     publications, discussions ouvertes avant le lot) n'en portait pas, et
//     la compter par-dessus le total serveur doublait le compte (contre-revue),
//   · plus les RÉPONSES des commentaires chargés (le serveur ne compte que le
//     premier niveau, comme avant : elles ne sont connues qu'une fois le fil
//     ouvert et hydraté).
// Sans `commentsTotal` (repli sans fonction SQL, contenu de démonstration,
// commentaire d'activité), on compte la liste, exactement comme avant.
function commentaireEnAttente(c) {
  return !!c && !c.fromSupabase && (c._pending === true || c._failed === true);
}
function nbCommentairesPost(p) {
  var liste = (p && Array.isArray(p.comments)) ? p.comments : [];
  var charges = commentThreadCount(liste);
  if (!p || !Number.isSafeInteger(p.commentsTotal) || p.commentsTotal < 0) return charges;
  var premierNiveau = 0, serveur = 0, locaux = 0;
  // ⚠️ LE DÉCOR D'UN EXEMPLE COMPTE AUSSI (2026-11-10, audit du lot 28). Sur une
  // publication d'exemple, une ligne sans drapeau est le décor (`buildSeed`),
  // jamais en base : le total serveur ne la connaît pas. Sans ceci, un exemple
  // dont la discussion pagine (31 vrais commentaires et plus) affichait
  // « Discussion (30) » au-dessus de 31 lignes. Sur une vraie publication, la
  // règle reste celle d'avant : une ligne sans drapeau ni attente est périmée.
  var exemple = !p.fromSupabase && typeof _ciEstExemple === "function" && _ciEstExemple(p);
  liste.forEach(function (c) {
    if (!c) return;
    premierNiveau++;
    if (c.fromSupabase) serveur++; else if (commentaireEnAttente(c) || exemple) locaux++;
  });
  var reponses = charges - premierNiveau;
  return Math.max(p.commentsTotal, serveur) + locaux + reponses;
}

function allPassions() {
  const custom = (state && state.user && state.user.customPassions) || [];
  return [...PASSIONS, ...custom];
}
function passionById(id) {
  var trouve = allPassions().find(p => p.id === id);
  if (trouve) return trouve;
  // ── Lot flat_passions_v1 : le référentiel plat sert de REPLI D'AFFICHAGE ──
  // ⚠️ SANS CE REPLI, TOUTE PASSION DU RÉFÉRENTIEL S'AFFICHE « ✨ Passion ».
  // `allPassions()` ne connaît que les 19 du socle embarqué plus les passions
  // personnelles : un identifiant venu de la recherche (« moto-enduro ») lui est
  // inconnu, et le générique prenait sa place — dans la bulle du Fil, dans le
  // rail du Profil, dans le Studio. Mesuré à l'écran par Benjamin sur la
  // preview du 2026-09-01.
  //
  // ⚠️ C'est un défaut DÉJÀ trouvé et corrigé par le lot TAXO-1, et que ce lot
  // avait laissé revenir en reprenant ses données sans son correctif. Pire que
  // l'affichage : `ajouterPassionAuCompte` RECOPIE `emoji` et `color` dans
  // l'entrée qu'elle crée, donc la valeur générique était PERSISTÉE.
  //
  // ⚠️ C'est un ajout d'AFFICHAGE, et rien d'autre. `estPassionCanonique` n'est
  // pas touchée : le serveur reste seul juge de ce qui est publiable, et aucune
  // passion ne devient publiable parce qu'elle sait s'afficher.
  try {
    if (window.PassioPassions && PassioPassions.actif()) {
      var pl = PassioPassions.parId(id);
      if (pl) return { id: pl.id, emoji: pl.emoji, label: pl.label, color: pl.color };
    }
  } catch (e) {}
  // Passions précises du contenu d'exemple (app-01, 2026-11-01) : nommées sans
  // le référentiel. Même règle que le repli ci-dessus — de l'affichage, rien
  // de plus. Après le référentiel : quand il est chargé, c'est lui qui parle.
  try {
    if (typeof PASSIONS_EXEMPLES !== "undefined" && Object.prototype.hasOwnProperty.call(PASSIONS_EXEMPLES, id)) {
      var px = PASSIONS_EXEMPLES[id];
      return { id: id, emoji: px.emoji, label: px.label, color: px.color };
    }
  } catch (e) {}
  return { emoji: "✨", label: "Passion", color: "#8b5cf6" };
}

// Filtre d'AFFICHAGE de la colonne jsonb `profiles.passions` (la liste des
// passions d'un compte, publiée par `supaUpsertProfile`).
//
// ⚠️ Cette colonne a DEUX rôles, et c'est ce qui a causé un défaut le 2026-08-30 :
// (a) la liste des passions montrée aux visiteurs, et (b) la sauvegarde serveur de
// MES propres passions, relue par la reconstruction du boot quand un appareil neuf
// n'a ni état local ni `user_state`. Le lot UI-8 retirait les passions archivées à
// la SOURCE pour servir (a) — ce qui vidait (b) et rendait une passion rangée
// définitivement irrécupérable après un changement de téléphone.
//
// La règle est donc : on publie TOUT (marqué `archived`), et on filtre ICI, à
// chaque endroit qui MONTRE les passions de quelqu'un. Une entrée sans marqueur
// vient d'un client antérieur au correctif : elle est considérée vivante.
// ══════════════════════════════════════════════════════════════════════════
// CLASSIFICATION DES PASSIONS (ADR-010)
// ──────────────────────────────────────────────────────────────────────────
// Une seule question — « cet identifiant existe-t-il dans le référentiel ? » —
// et des POLITIQUES distinctes par type d'objet. La clé étrangère est la même
// sur les cinq tables ; l'invariant PRODUIT, lui, ne l'est pas.
//
// AUTORITÉ. La table Supabase `passions` fait foi. Elle est en lecture publique
// (policy `passions_select_all`) et tient 19 lignes : on la charge UNE fois, en
// arrière-plan, et on la garde en cache. `PASSIONS` (app-01) sert de REPLI —
// jamais d'autorité — pour que le chargement puisse échouer sans bloquer les 19
// passions existantes.
//
// ⚠️ NI le drapeau `custom: true`, NI le préfixe `custom_` ne servent de
// discriminant. Le drapeau ne vit que dans `state.user.customPassions` et
// disparaît sur un appareil neuf (la reconstruction du boot rebâtit les profils
// depuis le jsonb `profiles.passions` sans le restaurer) : s'y fier échouerait
// précisément dans le cas qu'on cherche à traiter. Le préfixe est une liste
// NOIRE, qui ne couvre ni la sentinelle « autre », ni « test », ni la chaîne
// vide. La liste blanche rejette les quatre d'un coup.
let _referentielPassions = null;   // Set des ids réels, ou null tant qu'inconnu
// ⚠️ « CHARGÉ » ET « CHARGÉ ENTIÈREMENT » SONT DEUX ÉTATS, et les confondre a un
// coût mesurable. Les branches d'échec ci-dessous publient volontairement un Set
// PARTIEL (« garder ce qu'on a plutôt que rien »), mais le cache à un seul coup
// `if (_referentielPassions) return;` le figeait alors POUR LA SESSION : une
// coupure réseau à la 2ᵉ des 6 pages installait une liste blanche tronquée, et
// `estPassionCanonique` refusait ensuite à la publication des milliers de
// passions parfaitement légitimes — sans erreur, sans message, sans seconde
// tentative. Le drapeau ne passe à `true` qu'à la sortie PROPRE de la boucle.
let _referentielComplet = false;
let _referentielEnCours = false;
let _referentielEnCoursDepuis = 0;
const REFERENTIEL_VOL_MAX_MS = 60000;
// ── Liste blanche GARDÉE SUR L'APPAREIL (2026-11-09) ──────────────────────
// Chaque démarrage, visiteurs compris, relisait les 5 006 identifiants actifs :
// six requêtes, 36 Ko sur le fil (mesuré), 3 M d'appels cumulés — la troisième
// requête la plus coûteuse de la base, pour une liste qui gagne UNE passion par
// mois. La liste complète est gardée (IndexedDB, `idbReferentielLoad`, inactive
// hors artefact) et reprise telle quelle pendant 24 h ; seules les passions
// CRÉÉES depuis sont demandées au serveur (`_completerReferentielDepuis`).
const REFERENTIEL_CACHE_TTL_MS = 24 * 3600 * 1000;
// On remonte 36 h AVANT la date de la liste gardée : cette date est celle du
// téléphone, le filtre est celui du serveur — une horloge en retard ne doit pas
// faire manquer une passion créée entre-temps.
const REFERENTIEL_DELTA_MARGE_MS = 36 * 3600 * 1000;
// En deçà, une liste gardée n'est pas crue complète (le référentiel en compte 5 000).
const REFERENTIEL_CACHE_MIN = 1000;
// ⚠️ LA LECTURE D'INDEXEDDB EST BORNÉE, elle aussi (relevé par `audit-passio`) :
// `idb-store.js` borne l'OUVERTURE de la base, pas le `get`. Un `get` qui ne se
// règle jamais laissait la promesse du chargeur pendante et `_referentielEnCours`
// vrai jusqu'à la péremption « en vol » (60 s) — sans une page relue entre-temps.
const REFERENTIEL_CACHE_ATTENTE_MS = 3000;
let _referentielCacheConsulte = false;

// Chargement en arrière-plan. N'est JAMAIS attendu par le démarrage : tant qu'il
// n'a pas répondu, `estPassionCanonique` utilise le repli local.
// Diagnostic et bancs seulement — JAMAIS un chemin de rendu, même convention que
// `_repriseEtat` et que le couple `taille()` / `_etat()` de `passions-flat.js`.
// ⚠️ IL MANQUAIT, ET SON ABSENCE A COÛTÉ DEUX TOURS DE CI. « Chargé », « complet »
// et « en vol » sont trois états distincts, tous invisibles de l'extérieur : un
// banc ne pouvait donc NI attendre que le chargeur soit au repos, NI distinguer
// « la garde m'a fait ressortir » de « le scénario n'a rien produit ». Les deux
// rendent exactement le même symptôme — un registre vide.
window._referentielEtat = function () {
  return {
    taille: _referentielPassions ? _referentielPassions.size : 0,
    complet: _referentielComplet,
    enVol: _referentielEnCours,
  };
};

function _noterReprisePassions() {
  try { noterLectureAReprendre("passions", chargerReferentielPassions); } catch (_e) {}
}

// ⚠️ ELLE REND UNE PROMESSE, ET LE REJEU EN DÉPEND. Tant qu'elle rendait
// `undefined`, le pilote de reprise considérait le rejeu TERMINÉ à l'instant où
// il l'appelait : il consommait l'essai, trouvait le registre vide et désarmait
// la minuterie — alors que le vrai verdict tombait quelques secondes plus tard,
// avec personne pour le réinscrire. La promesse ne REJETTE jamais : elle se
// résout à chaque sortie, y compris les sorties précoces.
function chargerReferentielPassions() {
  var _fini = null;
  var _promesse = new Promise(function (r) { _fini = r; });
  function fini() { try { if (_fini) { _fini(); _fini = null; } } catch (_e) {} }
  try {
    if (_referentielPassions && _referentielComplet) { fini(); return _promesse; }  // déjà en cache, et COMPLET
    // ⚠️ « EN VOL » S'PÉRIME. Une promesse `fetch` qui ne se règle JAMAIS (réseau
    // mort sans rejet, cas courant sur mobile) laissait ce drapeau à `true` pour
    // toujours : la garde refusait alors TOUT chargement ultérieur, rejeux
    // compris, et le référentiel restait aux 19 identifiants du socle pour la
    // session — le verrou définitif que ce lot est censé empêcher.
    if (_referentielEnCours && (Date.now() - _referentielEnCoursDepuis) < REFERENTIEL_VOL_MAX_MS) {
      fini(); return _promesse;
    }
    if (typeof supa === "undefined" || !supa || !window._supaReal) { fini(); return _promesse; }
    // ⚠️ LA LISTE GARDÉE D'ABORD, UNE FOIS PAR SESSION (2026-11-09). Fraîche (moins
    // de 24 h) et entière, elle est publiée COMPLÈTE sans un seul aller-retour, et
    // les passions créées depuis arrivent en arrière-plan. Absente, périmée,
    // illisible ou trop courte : on relit tout, comme avant — et c'est cette
    // relecture-là, seulement si elle aboutit proprement, qui la remplace.
    if (!_referentielCacheConsulte && typeof window.idbReferentielLoad === "function") {
      _referentielCacheConsulte = true;
      _referentielEnCours = true;
      _referentielEnCoursDepuis = Date.now();
      var _relireTout = function () {
        _referentielEnCours = false;
        Promise.resolve(chargerReferentielPassions()).then(fini, fini);
      };
      Promise.race([
        Promise.resolve(window.idbReferentielLoad()),
        new Promise(function (r) { setTimeout(function () { r(null); }, REFERENTIEL_CACHE_ATTENTE_MS); }),
      ]).then(function (rec) {
        var frais = !!rec && Array.isArray(rec.ids) && rec.ids.length >= REFERENTIEL_CACHE_MIN
          && typeof rec.at === "number" && Math.abs(Date.now() - rec.at) < REFERENTIEL_CACHE_TTL_MS;
        if (!frais) { _relireTout(); return; }
        // Même règle que le rejeu : on AMORCE sur l'existant, on ne retranche rien.
        var garde = new Set(_referentielPassions || []);
        rec.ids.forEach(function (id) { if (typeof id === "string" && id) garde.add(id); });
        _referentielPassions = garde;
        _referentielComplet = true;
        _referentielEnCours = false;
        try { acquitterLecture("passions"); } catch (_e) {}
        fini();
        _completerReferentielDepuis(rec.at);
      }, _relireTout);
      return _promesse;
    }
    // ⚠️ `status = 'active'` N'EST PAS UN DÉTAIL : sans lui, ARCHIVER UNE PASSION
    // NE L'EMPÊCHE PAS D'ÊTRE PUBLIÉE. Le retrait de modération (2026-09-09) se
    // fait par `status = 'archived'` — la ligne reste, pour ne rien détruire et
    // pour que le nom ne soit pas recréé — mais elle doit alors sortir de ce
    // qui est PUBLIABLE, pas seulement de la recherche.
    // ⚠️ Ça ne rétracte rien : la liste locale `PASSIONS` reste le PLANCHER
    // (voir `estPassionCanonique`), donc les 19 historiques passent toujours,
    // même si cette requête échoue ou revient tronquée.
    // ⚠️ ET IL FAUT PAGINER. PostgREST plafonne une réponse à `max-rows`
    // (1 000 par défaut) : une requête simple ne ramenait donc que la MOITIÉ des
    // 1 912 passions actives, et les autres — parfaitement légitimes — étaient
    // refusées à la publication par `estPassionCanonique`, sans le moindre
    // message utile. Le commentaire d'`estPassionCanonique` redoutait déjà « une
    // réponse serveur partielle (plafond max-rows) » ; l'union avec la liste
    // locale ne sauve que les 19 du socle, pas les 900 autres.
    //
    // ⚠️ DÉFAUT RÉVÉLÉ PAR UN TEST, PAS PAR UN RAPPORT : sans `order by`, quelles
    // 1 000 lignes reviennent dépend du PLAN d'exécution. Ajouter le filtre
    // `status` a changé le plan, donc le sous-ensemble tiré, et `user-passions-miroir`
    // — qui tenait parce qu'un identifiant se trouvait hors des 1 000 premières —
    // est tombé. Un test qui tient par accident finit toujours par le dire.
    //
    // La boucle s'arrête dès qu'une page revient incomplète, et elle est BORNÉE :
    // un serveur qui rendrait toujours une page pleine ne la ferait pas tourner
    // sans fin. Le Set n'est publié qu'à la FIN — un chargement interrompu ne
    // doit jamais installer une liste partielle pour toute la session.
    // ⚠️ `PAGES_MAX × PAS` EST UN PLAFOND DUR, ET IL ÉTAIT MUET (2026-09-09).
    // Atteindre la borne publie un Set TRONQUÉ : `estPassionCanonique` refuse
    // alors des passions parfaitement légitimes, sans le moindre signal — le
    // défaut `max-rows` de ce matin, un cran plus haut et tout aussi silencieux.
    // La marge (40 000) n'est PAS la correction : la correction, c'est de le
    // DIRE. Le référentiel vise 5 000 entrées ; si cette trace paraît un jour,
    // c'est que la liste blanche complète a cessé d'être le bon mécanisme
    // (voir docs/PASSIONS_CAPACITE_ETUDE_2026-09-09.md §3.2).
    var PAS = 1000;
    var PAGES_MAX = 40;
    // ⚠️ ON AMORCE SUR CE QUI EST DÉJÀ CONNU, ET C'EST OBLIGATOIRE DEPUIS QUE
    // LE CHARGEMENT PEUT ÊTRE REJOUÉ. `vus` est recréé à chaque appel, et les
    // branches d'échec publient `vus` telle quelle : un rejeu qui repart de la
    // page 0 et casse à la page 1 REMPLAÇAIT donc 3 000 identifiants par 1 000.
    // `estPassionCanonique` refusait alors à la publication 2 000 passions
    // légitimes — pour un rejeu censé RÉPARER. C'est l'invariant écrit plus bas :
    // « LE RÉFÉRENTIEL SERVEUR AJOUTE, IL NE RETRANCHE PAS » (2026-08-31), que
    // le cache à un seul coup faisait tenir tout seul et que sa levée a exposé.
    var vus = new Set(_referentielPassions || []);
    var page = 0;
    _referentielEnCours = true;
    _referentielEnCoursDepuis = Date.now();
    function suite() {
      if (page >= PAGES_MAX) {
        // `diagLog` vit dans app-08, chargé APRÈS celui-ci : l'appel est
        // asynchrone donc la fonction existe, mais le `typeof` reste
        // obligatoire — un ReferenceError ici serait avalé par le `catch`
        // englobant et emporterait la publication du Set avec lui.
        try {
          if (typeof diagLog === "function") {
            diagLog("⚠️ referentiel passions TRONQUÉ à " + vus.size +
                    " ids (plafond " + (PAGES_MAX * PAS) + ") — des passions légitimes seront refusées à la publication");
          }
        } catch (e) {}
        if (vus.size) _referentielPassions = vus;
        // Le plafond n'est pas une panne : rejouer ne rendrait pas une ligne de
        // plus. On ne s'inscrit donc PAS à la reprise, mais on ne prétend pas
        // non plus être complet — la trace ci-dessus reste le seul signal.
        _referentielEnCours = false;
        fini();
        return;
      }
      var debut = page * PAS;
      supa.from("passions").select("id").eq("status", "active").range(debut, debut + PAS - 1)
        .then(function (r) {
          try {
            if (!r || r.error || !Array.isArray(r.data)) {
              // Échec en cours de route : on garde ce qu'on a plutôt que rien,
              // et le repli local reste le plancher.
              if (vus.size) _referentielPassions = vus;
              _referentielEnCours = false;
              // Une COUPURE se rejoue (la liste blanche tronquée refuserait des
              // publications légitimes) ; un REFUS du serveur, non.
              if (!r || estEchecReseau(r.error)) _noterReprisePassions();
              fini();
              return;
            }
            r.data.forEach(function (x) { if (x && x.id) vus.add(x.id); });
            if (r.data.length < PAS) {
              if (vus.size) _referentielPassions = vus;
              _referentielComplet = true;
              _referentielEnCours = false;
              acquitterLecture("passions");
              // La SEULE porte d'écriture de la liste gardée : la sortie propre de
              // la pagination. Jamais une coupure, un plafond ni un repli.
              try { if (typeof window.idbReferentielSave === "function") window.idbReferentielSave(Array.from(vus)); } catch (_e) {}
              fini();
              return;
            }
            page++;
            suite();
          } catch (e) {
            // ⚠️ CE `catch` NE RÉINSCRIVAIT NI NE JOURNALISAIT RIEN : une levée
            // ici (y compris dans `_noterReprisePassions` lui-même) éteignait la
            // reprise en silence, avec une liste blanche possiblement tronquée.
            if (vus.size) _referentielPassions = vus;
            _referentielEnCours = false;
            try { if (typeof diagLog === "function") diagLog("✗ referentiel passions : " + (e && e.message)); } catch (_e) {}
            fini();
          }
        })
        .catch(function (e) {
          if (vus.size) _referentielPassions = vus;
          _referentielEnCours = false;
          if (estEchecReseau(e)) _noterReprisePassions();
          fini();
        });
    }
    suite();
    return _promesse;
  } catch (e) {
    // ⚠️ LE DRAPEAU « EN VOL » DOIT RETOMBER MÊME ICI. Une levée synchrone
    // (un `supa.from` absent, un SDK à moitié construit) laisserait sinon
    // `_referentielEnCours` à `true` POUR TOUJOURS : la garde d'entrée
    // refuserait alors tout chargement ultérieur, et le référentiel resterait
    // aux 19 passions du socle pour toute la session — un verrou définitif posé
    // par un `catch` vide, la faute de famille que ce dépôt connaît déjà.
    _referentielEnCours = false;
    fini();
    return _promesse;
  }
}

// Le complément de la liste gardée (2026-11-09) : UNE requête, qui rend les
// passions CRÉÉES depuis (ajoutées) et toutes celles qui ne sont plus ACTIVES
// (retirées) — quelques lignes. ⚠️ Retirer ici n'est pas la faute du
// 2026-08-31 (« le référentiel serveur ajoute, il ne retranche pas ») : celle-là
// prenait une réponse PARTIELLE pour un retrait ; ici chaque ligne DIT son statut.
// Sans ce retrait (relevé par `passio-red-team`), archiver une passion ne
// l'aurait plus retirée des publications d'un client honnête avant l'expiration
// de la liste gardée — le serveur, lui, ne refuse pas une passion archivée (clé
// étrangère seule). Une réponse PLEINE ne prouve pas qu'on a tout : la liste
// gardée est alors effacée, la session suivante relit tout.
// ⚠️ UNE COUPURE SE REJOUE (relevé par `audit-passio`) : supabase-js ne REJETTE
// pas sur une panne réseau, il rend `{ error }` — un `return` muet laissait donc
// la session entière sans les passions du jour (la liste gardée est déjà publiée
// COMPLÈTE, rien ne la relit), et une story ou un groupe dans l'une d'elles
// partait avec `passion_id: null`. Même partage que la pagination : une coupure
// s'inscrit à la reprise, un refus du serveur non. Rend une promesse qui ne
// rejette jamais — le pilote de reprise l'attend.
const REFERENTIEL_DELTA_MAX = 1000;
const NOM_REPRISE_COMPLEMENT = "passions_complement";
function _completerReferentielDepuis(at) {
  var noter = function (quoi, e) {
    try { if (typeof diagLog === "function") diagLog("referentiel passions : complément " + quoi + " (" + (e && (e.message || e.code) || "?") + ")"); } catch (_e) {}
  };
  var rejouer = function () { return _completerReferentielDepuis(at); };
  try {
    if (typeof supa === "undefined" || !supa || !window._supaReal || typeof at !== "number") return Promise.resolve();
    var depuis = new Date(at - REFERENTIEL_DELTA_MARGE_MS).toISOString();
    // Valeur entre guillemets : `.` et `:` sont réservés dans un `or` PostgREST.
    return Promise.resolve(supa.from("passions").select("id,status")
      .or('created_at.gt."' + depuis + '",status.neq.active').limit(REFERENTIEL_DELTA_MAX))
      .then(function (r) {
        if (!r || r.error || !Array.isArray(r.data)) {
          noter(r && r.error ? "refusé" : "illisible", r && r.error);
          if (!r || estEchecReseau(r.error)) noterLectureAReprendre(NOM_REPRISE_COMPLEMENT, rejouer);
          return;
        }
        if (!_referentielPassions) _referentielPassions = new Set();
        r.data.forEach(function (x) {
          if (!x || typeof x.id !== "string" || !x.id) return;
          if (x.status === "active") _referentielPassions.add(x.id);
          else _referentielPassions.delete(x.id);
        });
        acquitterLecture(NOM_REPRISE_COMPLEMENT);
        if (r.data.length >= REFERENTIEL_DELTA_MAX) {
          try { if (typeof window.idbReferentielClear === "function") window.idbReferentielClear(); } catch (_e) {}
        }
      }, function (e) {
        noter("en échec", e);
        if (estEchecReseau(e)) noterLectureAReprendre(NOM_REPRISE_COMPLEMENT, rejouer);
      });
  } catch (e) {
    noter("interrompu", e);
    return Promise.resolve();
  }
}

// ── Passions CRÉÉES DEPUIS L'APPLICATION (lot creation_passion_v1) ────────
// ⚠️ UN SET À PART, ET SURTOUT PAS `_referentielPassions`. Celui-là est un
// cache à UN SEUL COUP (`_referentielPassions && _referentielComplet`) : y écrire avant
// que le serveur ait répondu INTERDIRAIT le chargement du vrai référentiel
// pour toute la session, et `estPassionCanonique` retomberait sur les 19 du
// socle — donc refuserait de publier dans une passion parfaitement légitime.
//
// La passion vient d'être créée par `creer_passion` (RPC) : le serveur l'a
// écrite, la clé étrangère de `posts.passion_id` l'accepte. Sans cette
// mémoire, elle ne serait publiable qu'au PROCHAIN démarrage — on l'aurait
// créée puis refusée dans la foulée.
let _passionsCreees = new Set();

function enregistrerPassionCanonique(id) {
  try { if (id && typeof id === "string") _passionsCreees.add(id); } catch (e) {}
}

// L'identifiant existe-t-il réellement dans le référentiel ?
// ⚠️ LE RÉFÉRENTIEL SERVEUR AJOUTE, IL NE RETRANCHE PAS. Corrigé le 2026-08-31.
//
// La première version rendait `_referentielPassions.has(id)` DÈS que le cache
// était rempli — le serveur pouvait donc RÉTRÉCIR la liste. Or `_referentielPassions`
// est un cache à UN SEUL COUP (`_referentielPassions && _referentielComplet` ci-dessus,
// et depuis le 2026-09-10 le rejeu réseau AMORCE `vus` sur l'existant, pour que
// rechargement ne puisse jamais dire RETRAIT) :
// une réponse serveur partielle — plafond `max-rows` de PostgREST, réponse
// tronquée, panne à mi-parcours — s'installait pour toute la session et
// interdisait DÉFINITIVEMENT de publier dans une passion parfaitement légitime.
// Un incident serveur passager devenait un blocage client permanent.
//
// La liste locale est donc un PLANCHER, pas un repli : la migration du
// 2026-08-15 a vérifié que ces identifiants existent réellement en production,
// et la clé étrangère empêche d'en supprimer un qui soit référencé. Le serveur
// ne peut qu'en AJOUTER — c'est le cas d'une liste locale en retard, que ce
// mécanisme sert précisément à couvrir.
//
// Et si l'un des 19 était malgré tout supprimé côté serveur (aucune ligne ne le
// référençant), l'union le laisserait passer : l'insert repartirait alors en
// 23503, que `supaPublishPostWithRetry` traite déjà comme une erreur définitive
// avec un message honnête. Un faux négatif bloque une publication vraie ; un
// faux positif ne coûte qu'un aller-retour et un message juste. L'asymétrie
// tranche.
function estPassionCanonique(id) {
  if (!id || typeof id !== "string") return false;
  try {
    if (_passionsCreees.has(id)) return true;   // créée à l'instant par ce compte
    if (_referentielPassions && _referentielPassions.has(id)) return true;
    if (typeof PASSIONS === "undefined" || !Array.isArray(PASSIONS)) return false;
    for (var i = 0; i < PASSIONS.length; i++) if (PASSIONS[i] && PASSIONS[i].id === id) return true;
  } catch (e) {}
  return false;
}

// Les trois états possibles, nommés une fois pour toutes.
function classerPassion(id) {
  if (id === null || id === undefined || id === "") return "null";
  return estPassionCanonique(id) ? "canonique" : "non_canonique";
}

// ── POLITIQUE : la passion est OBLIGATOIRE (posts, events) ────────────────
// `null` ET `non_canonique` sont refusés. Rend `{ ok, motif }` — l'appelant
// décide du message, car il seul sait quel geste l'utilisateur vient de faire.
function requiredCanonicalPassion(id) {
  var c = classerPassion(id);
  if (c === "canonique") return { ok: true, valeur: id };
  return { ok: false, motif: c };   // "null" | "non_canonique"
}

// ── POLITIQUE : la passion est FACULTATIVE (profiles, stories, conversations) ──
// `null` est accepté ; tout identifiant non nul DOIT être canonique, sinon il est
// normalisé en `null`. On ne bloque jamais l'écriture pour ça : l'objet a une
// raison d'exister indépendante de son classement.
function optionalCanonicalPassion(id) {
  return estPassionCanonique(id) ? id : null;
}

// ── CATALOGUE PUBLIABLE (sortie A du 2026-08-30) ──────────────────────────
// `docs/PASSION_PERSONNALISEE_FK_2026-08-30.md` : une passion absente du
// référentiel ne PEUT PAS être écrite dans `posts`/`events` — la clé étrangère
// est infranchissable côté client, la table `passions` n'exposant qu'une policy
// SELECT. On cesse donc de la PROPOSER là où elle ne peut pas aboutir.
//
// ⚠️ On ne supprime ni ne transforme AUCUNE passion personnalisée existante :
// elle reste dans `state.user.customPassions`, reste un centre d'intérêt du fil
// (le filtre de lecture est 100 % local, il fonctionne parfaitement) et reste
// affichée partout où elle est déjà posée. Seule la porte d'ÉCRITURE se ferme.
function passionsPubliables() {
  var l = (typeof allPassions === "function") ? allPassions() : [];
  return l.filter(function (p) { return p && estPassionCanonique(p.id); });
}

// La passion sous laquelle CE compte publie par défaut : l'active si elle est
// publiable, sinon la première passion vivante qui l'est. Rend `null` quand le
// compte n'en a AUCUNE — l'appelant renonce alors, il n'invente jamais.
function passionParDefautPourPublier() {
  try {
    var cp = (typeof currentProfile === "function") ? currentProfile() : null;
    if (cp && estPassionCanonique(cp.passion)) return cp.passion;
    var vivantes = (typeof passionsVivantes === "function")
      ? passionsVivantes()
      : ((state && state.user && state.user.profiles) || []);
    for (var i = 0; i < vivantes.length; i++) {
      if (vivantes[i] && estPassionCanonique(vivantes[i].passion)) return vivantes[i].passion;
    }
  } catch (e) {}
  return null;
}

// Classement d'une REPUBLICATION. Le partage est MA publication : il hérite du
// classement de la source quand celui-ci peut partir, et retombe sur le mien
// sinon (source locale rangée dans une passion personnelle, ou source sans
// passion). Il ne recopie jamais un classement qui ferait refuser l'insert.
function passionDeRepartage(source) {
  return estPassionCanonique(source) ? source : passionParDefautPourPublier();
}

// Un échec de publication n'est pas toujours un échec de RÉSEAU. Quand la cause
// est le classement, le dire — l'ancien message « connexion lente » invitait à
// retenter une opération qui ne pouvait pas aboutir (cf. le document ci-dessus).
// Rend `null` si le dernier échec n'était pas de cette nature.
// ⚠️ GARDE COMMUNE AUX PRODUCTEURS DE PUBLICATION (2026-08-31).
// À appeler AVANT toute mutation locale. Rend `true` quand la publication ne
// peut PAS aboutir, après avoir dit pourquoi et quoi faire.
//
// LE DÉFAUT QU'ELLE FERME. Les quatre producteurs — bobine, partage de bobine,
// partage de post, partage d'événement — créaient l'objet dans `state.userPosts`
// puis appelaient `supaPublishPostWithRetry`. Le garde central refusait ensuite
// la passion non canonique… mais le post était déjà là : visible chez son
// auteur, jamais arrivé au serveur, perdu au changement d'appareil. C'est
// exactement le motif de perte silencieuse que ce chantier ferme.
//
// L'invariant : si aucune passion canonique n'est disponible, AUCUNE publication
// locale optimiste n'est créée. Le refus précède la mutation, pas seulement la
// requête réseau.
function publicationRefuseeFautePassion(passion) {
  if (estPassionCanonique(passion)) return false;
  var mienne = passionParDefautPourPublier();
  toast(mienne
    ? "Choisis une passion pour publier."
    : "⚠️ Ajoute une passion du catalogue pour publier — tes passions personnelles rangent ton fil, mais on ne peut pas encore y publier.");
  return true;
}

function messageEchecPassion() {
  var c = window._passioEchecPublication;
  if (c === "passion_absente") return "Choisis une passion avant de publier.";
  if (c === "passion_inconnue") return "Cette passion n'existe que chez toi : elle range ton fil, mais on ne peut pas encore y publier. Choisis une passion du catalogue.";
  if (c === "identifiant_pris") return "Cette publication n'a pas pu être enregistrée (identifiant déjà utilisé). Publie-la à nouveau.";
  return null;
}

function passionsPubliques(list) {
  if (!Array.isArray(list)) return [];
  // ⚠️ `_parDefaut` RETIRÉ AUSSI (2026-09-22) : le profil de remplissage n'est
  // pas une passion. Publié tel quel, mon profil annonçait QUATRE passions aux
  // visiteurs quand le mien en comptait trois — « Musique » comprise, que
  // personne n'a choisie. Il reste dans le jsonb (c'est la sauvegarde du
  // compte), il ne se montre pas.
  return list.filter(function (p) { return p && p.id && !p.archived && !p._parDefaut; });
}

// ══════════════════════════════════════════════════════════════════════════
// L'IDENTITÉ AFFICHÉE — un pseudo, et les passions dessous
// ──────────────────────────────────────────────────────────────────────────
// Refonte multi-passion §2 : partout où quelqu'un apparaît, on montre SON
// profil principal, et ses passions sous son pseudo :
//
//     Benjamin
//     Moto · Podcast · Voyage
//
// Un seul rendu, ici, pour toutes les surfaces (cartes de publication,
// commentaires et réponses, messages, notifications, activités, aperçus de
// profil, résultats de recherche, réactions). Chaque surface avait sa propre
// façon d'écrire un nom : c'est exactement ce qui avait fait diverger les deux
// tables de libellés de mood et les deux écrans de profil.
//
// ⚠️ TROIS RÈGLES, chacune payée par un défaut réel de ce dépôt.
//
// ① `passionsPubliques()` et JAMAIS la liste brute. Le jsonb `profiles.passions`
//    contient AUSSI les passions archivées, marquées `archived: true` — c'est
//    délibéré, la colonne sert de sauvegarde relue au démarrage d'un appareil
//    neuf. Les afficher telles quelles ferait réapparaître chez tout le monde
//    ce qu'un utilisateur a rangé (porte dérobée ② du lot UI-8).
// ② Ces libellés sont DU CONTENU D'AUTRUI : toute session authentifiée écrit
//    librement sa propre ligne `profiles`. Ils passent par `escapeHtml`.
// ③ Le rendu est BORNÉ (3 passions + « +N ») et tient sur une ligne tronquée :
//    une identité qui déborde pousse l'action à côté d'elle hors de l'écran.
var IDENT_PASSIONS_MAX = 3;

// Les passions d'un compte, telles qu'un VISITEUR a le droit de les voir.
// Trois sources, dans l'ordre de fiabilité : la liste publiée (jsonb), la
// passion principale, et — pour moi seulement — mes passions vivantes locales.
function passionsAffichables(u) {
  if (!u) return [];
  var brut = null;
  try {
    var estMoi = (u.id === "me")
      || (typeof MY_UID !== "undefined" && MY_UID && u.id === MY_UID);
    if (estMoi && typeof passionsVivantes === "function") {
      brut = passionsVivantes().map(function (p) {
        var meta = {};
        try { meta = passionById(p.passion) || {}; } catch (e) {}
        return { id: p.passion, emoji: p.emoji || meta.emoji, label: meta.label || p.passion };
      });
    }
  } catch (e) {}
  if (!brut) {
    var liste = Array.isArray(u.passions) ? u.passions : null;
    if (liste) brut = passionsPubliques(liste);
    else if (u.passion) brut = [{ id: u.passion }];
    else brut = [];
  }
  return brut.map(function (p) {
    var meta = {};
    try { meta = passionById(p.id) || {}; } catch (e) {}
    // ⚠️ L'ORDRE compte : `passionById` ne rend jamais null et retombe sur
    // `{ label: "Passion" }`. Un libellé publié par l'auteur (passion hors
    // catalogue) serait sinon définitivement inatteignable.
    var duCatalogue = (meta.label && meta.label !== "Passion") ? meta.label : "";
    return {
      id: p.id,
      emoji: p.emoji || meta.emoji || "✨",
      label: duCatalogue || p.label || "Passion",
    };
  }).filter(function (p) { return !!p.id; });
}

// « Moto · Podcast · Voyage », borné. Rend "" quand il n'y a rien à dire —
// et l'appelant ne doit alors rien peindre du tout (une ligne vide sous un
// pseudo se lit comme un chargement qui n'arrive jamais).
function identitePassionsTexte(u, max) {
  var liste = passionsAffichables(u);
  if (!liste.length) return "";
  var n = max || IDENT_PASSIONS_MAX;
  var noms = liste.slice(0, n).map(function (p) { return _passionCourteIdent(p.label); });
  if (liste.length > n) noms.push("+" + (liste.length - n));
  return noms.join(" · ");
}

// « Yoga / Bien-être » → « Yoga ». Affichage seul ; la clé métier ne bouge pas.
// (Jumelle de `_passionCourte`, app-06, qui n'est pas encore chargée ici.)
function _passionCourteIdent(label) {
  var s = String(label || "");
  var i = s.search(/\s*[\/&·]\s*/);
  return (i > 0 ? s.slice(0, i) : s).trim() || s;
}

// La ligne à poser SOUS le pseudo, ou "" s'il n'y a rien à montrer.
// `cls` permet à une surface d'ajuster sa taille sans dupliquer le rendu.
function identitePassionsHTML(u, cls) {
  var t = identitePassionsTexte(u);
  if (!t) return "";
  return '<div class="ident-passions' + (cls ? " " + escapeHtml(cls) : "") + '" title="'
    + escapeHtml(t) + '">' + escapeHtml(t) + '</div>';
}

// ══════════════════════════════════════════════════════════════════════════
// L'IDENTITÉ CLIQUABLE A ÉTÉ RETIRÉE DES DEUX EN-TÊTES DE PROFIL (2026-09-02)
// ──────────────────────────────────────────────────────────────────────────
// `identitePassionsChipsHTML`, `identitePassionsLiensHTML`, `_identPassionOnclick`
// et `IDENT_PASSIONS_MAX_PROFIL` vivaient ici. Elles rendaient, sous le pseudo,
// une rangée de pastilles ouvrant chacune `openPassionExplorer` — demande de
// Benjamin du 2026-09-01.
//
// Le 2026-09-02, le rail de passions du profil est devenu lui aussi une rangée
// de pastilles de texte (« les onglets ronds violets, c'est trop gros trop
// visible ») : le profil nommait alors les mêmes passions DEUX fois, à 5 px
// d'écart. Arbitrage de Benjamin, même jour : « on va supprimer les titres de
// passion dans le profil sous le pseudo et garder seulement les bulles
// dessous. » Les quatre fonctions n'avaient plus d'appelant : elles sont
// parties avec leurs règles CSS (`.ident-passions-links`, `.ident-passion-*`),
// plutôt que de survivre à leur cible — le piège le plus fréquent de ce dépôt.
//
// ⚠️ CE QUI RESTE, ET QU'IL NE FAUT PAS CONFONDRE : `identitePassionsHTML` /
// `identitePassionsTexte` (ci-dessus) rendent la ligne de TEXTE INERTE des
// surfaces denses — cartes de commentaire, listes de personnes, recherche,
// inbox, notifications. Elles sont toujours vivantes, et ADR-011 §3 avec elles.
//
// ⚠️ `openPassionExplorer(pid, retourUserId)` (app-07) garde son second argument
// et son lien « ← Retour au profil ». Ce jour est venu le 2026-11-30 : la
// passion d'un post est cliquable, et dans le profil visité elle passe l'auteur
// en retour (`_ouvrirPassionDepuisPost`) — sans lui, la personne devenait
// introuvable (`openModal` n'empile pas).
// ══════════════════════════════════════════════════════════════════════════

function userById(id) {
  if (id === "me" || (typeof MY_UID !== "undefined" && MY_UID && id === MY_UID)) {
    const p = currentProfile ? currentProfile() : null;
    const g = state.user.general || {};
    return { id, name: (g.username || p?.name || state.user.name || "Moi"), avatar: (p?.color || "#8b5cf6"), profileEmoji: (p?.emoji || "✨"), photoUrl: g.avatarPhoto || null };
  }
  return state.seed.users.find(u => u.id === id);
}

// ===== AVATARS (photo de profil partagée) =====
// Un profil peut désormais avoir une vraie photo (URL Storage, colonne
// profiles.avatar_url) en plus de l'emoji+couleur. Ces helpers centralisent le
// rendu pour que la photo se propage PARTOUT (fil, commentaires, messages,
// profils) dès qu'elle est connue. `u` = objet user/profil.
function _userPhoto(u) {
  if (!u) return null;
  return u.photoUrl || u.avatarPhoto || u.avatar_url || null;
}
// Style `background:` d'un avatar : la photo si dispo, sinon la couleur.
// URL destinée à `url('…')` DANS un attribut style. Le contenu vient de `profiles`
// d'un AUTRE utilisateur : une apostrophe suffisait à refermer l'url(), puis
// l'attribut style, puis à ouvrir un gestionnaire d'événement. Politique de schéma
// (comme safeUrlAttr) + neutralisation de tout ce qui peut refermer quoi que ce soit.
function _cssUrl(u) {
  const s = String(u || "").trim();
  if(passioMediaProteges.parser(s)||passioMediaProteges.local(s)||/media\.passio\.invalid/i.test(s))return null;
  // data:image en base64 : l'alphabet est clos, rien à neutraliser — mais on exige
  // la forme exacte, sinon on refuse (un « data:image/x;… » libre serait un vecteur).
  if (/^data:image\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/=]+$/i.test(s)) return s;
  if (!/^(https?:\/\/|blob:)/i.test(s)) return null;
  // ⚠️ `&#` aussi (audit 2026-11-06) : dans un attribut, le parseur HTML décode une
  // référence numérique SANS point-virgule (`&#39` donne `'`, `&#59` donne `;`) AVANT le
  // CSS, et la valeur ressortait de son `url(` pour poser d'autres déclarations.
  // L'esperluette d'une requête (`?width=…&quality=…`) n'est jamais suivie de `#`.
  return s.replace(/[()'"\\<>;\s]/g, function (c) {
    return "%" + c.charCodeAt(0).toString(16).toUpperCase().padStart(2, "0");
  }).replace(/&#/g, "%26%23");
}
// Couleur/dégradé posé dans un attribut style. Même origine, même exigence : on
// refuse tout ce qui permettrait de sortir de la déclaration ou d'aller chercher
// une ressource externe.
function _cssColor(c) {
  const s = String(c || "").trim();
  // `&` et `\\` (audit 2026-11-06) : une référence `&#59` redevient `;` au décodage de
  // l'attribut, un échappement CSS `\\3b` au parsage du style. Aucune couleur n'en a besoin.
  if (!s || /["'<>;{}&\\]|url\s*\(|expression\s*\(|@import/i.test(s)) return "#8b5cf6";
  return s;
}
// Style `background:` d'un avatar : la photo si dispo, sinon la couleur.
//
// ⚠️ LES AVATARS ÉTAIENT SERVIS EN PLEINE RÉSOLUTION (2026-09-12). `passioThumb`
// existe depuis le lot CDN et n'avait que TROIS appelants, tous sur des images de
// PUBLICATION : aucun avatar n'y passait.
// ⚠️ ET L'ORDRE DE GRANDEUR SE DIT JUSTE, SOUS PEINE DE NE PLUS ÊTRE CRU :
// `changeAvatarPhoto` recadre à 480×480 en JPEG 0,9, donc un avatar PRODUIT PAR
// L'APPLICATION pèse quelques dizaines de Ko. Le fichier de 2,59 Mo mesuré dans
// le seau est un RÉSIDU (import direct d'avant le recadrage), pas la norme. Le
// gain réel est 480 → 192 px, soit environ quatre fois moins de pixels à chaque
// rendu — vrai, utile, et beaucoup plus modeste que « 2,59 Mo pour 40 px ».
//
// ⚠️ CE POINT D'ENTRÉE COUVRE SES TRENTE-NEUF APPELANTS, ET RIEN DE PLUS.
// Il ne faut PAS lire « le correctif vit ici et nulle part ailleurs » : la
// première version de ce commentaire l'écrivait, et c'était faux. NEUF autres
// surfaces peignent une image d'utilisateur sans passer par ici — photos de
// groupe (liste Messages, en-tête de conversation, configurateur), photos et
// couvertures de passion, tuile de profil, et mon propre avatar/couverture.
// Elles ont été rattrapées une par une le même jour, et le verrou ④ les nomme.
// **Un point d'entrée unique pour SES appelants n'est pas un point d'entrée
// unique pour la fonctionnalité** — le vérifier au `grep`, pas au raisonnement.
//
// ⚠️ LA LARGEUR EST UN ARGUMENT, PAS UNE CONSTANTE. Les avatars vont de 22 px
// (`.avatar.xs`) à 116 px (`.main-profile-avatar`) : un nombre unique servirait
// soit du flou sur le grand, soit du gaspillage sur les petits. Le défaut de
// 192 px couvre tout jusqu'à `.avatar.xl` (92 px) sur un écran à 2×, et le seul
// consommateur plus grand demande sa propre taille.
//
// ⚠️ LA COULEUR RESTE SOUS LA PHOTO, et c'est une garde, pas une décoration.
// Un avatar est un `background`, donc il n'a AUCUN `onerror` : si l'image échoue,
// l'ancienne version ne laissait rien — ni couleur (elle n'était pas posée), ni
// emoji (`avatarInner` rend "" dès qu'une photo existe). Un rond vide, sans une
// erreur. La couleur est désormais la couche du dessous : elle ne se voit que si
// la photo manque, ce qui est exactement son rôle.
function avatarBg(u, largeur) {
  const ph = _userPhoto(u);
  // Vignette AVANT l'échappement CSS (`_cssUrl` ne neutralise que de quoi refermer
  // l'url()). Depuis le 2026-11-09, `passioThumb` ne demande plus de transformation :
  // un avatar envoyé a sa version légère de 352 px, un ancien est servi tel quel.
  const vignette = ph ? passioThumb(ph, largeur || 192) : null;
  const safe = vignette ? _cssUrl(vignette) : null;
  const couleur = _cssColor((u && (u.avatar || u.color)) || "#8b5cf6");
  if (safe) return "url('" + safe + "') center/cover, " + couleur;
  return couleur;
}
// Contenu interne d'un avatar : rien si photo (elle remplit le fond), sinon emoji.
// ⚠️ La valeur est insérée telle quelle en HTML par ses 38 appelants : c'est ICI
// qu'il faut échapper. `profiles.emoji` est un champ libre — un utilisateur pouvait
// y placer `<img src=x onerror=…>` et le faire exécuter chez quiconque le croisait.
function avatarInner(u) {
  if (_userPhoto(u)) return "";
  const raw = (u && (u.profileEmoji || u.emoji)) || ((u && u.name && u.name[0]) || "?");
  return escapeHtml(raw);
}

// Met en cache / rafraîchit un profil DISTANT dans state.seed.users à partir
// d'une ligne `profiles` Supabase (id, username, emoji, color, avatar_url…).
// → userById() renvoie alors les infos fraîches (photo comprise) et toute modif
// d'un autre utilisateur se propage à l'écran au prochain rendu.
function cacheRemoteProfile(p) {
  if (!p || !p.id) return;
  // La résolution groupée et la messagerie partagent la MÊME autorité mémoire.
  // Une ligne partielle (embed de post) actualise l'identité, mais ne rajeunit
  // pas les passions/bio qu'elle n'a pas relues. Le temps réel fournit une
  // ligne complète et renouvelle ainsi le cache sans requête supplémentaire.
  try {
    if (typeof _profileCache !== "undefined") {
      const precedent = _profileCache.get(p.id) || {};
      const copie = { ...precedent };
      ["username", "emoji", "color", "passion_id", "passions", "bio"].forEach(function (champ) {
        if (Object.prototype.hasOwnProperty.call(p, champ)) copie[champ] = p[champ];
      });
      if (Object.prototype.hasOwnProperty.call(p, "avatar_url")) copie.photoUrl = p.avatar_url;
      if (["username", "emoji", "color", "avatar_url", "passion_id", "passions", "bio"].every(function (champ) {
        return Object.prototype.hasOwnProperty.call(p, champ);
      })) {
        copie.resolvedAt = Date.now();
        copie.resolvedOwner = typeof MY_UID !== "undefined" ? MY_UID : null;
      }
      _profileCache.set(p.id, copie);
    }
  } catch (e) { try { diagLog("profil_cache: " + (e && e.message)); } catch (_) {} }
  if (typeof MY_UID !== "undefined" && p.id === MY_UID) return; // « moi » = currentProfile
  state.seed.users = state.seed.users || [];
  const entry = {
    id: p.id,
    name: p.username || "Passionné",
    handle: p.handle,
    avatar: p.color || "#8b5cf6",
    profileEmoji: p.emoji || "✨",
    photoUrl: p.avatar_url || null,
    passion: p.passion_id || undefined,
    // ⚠️ Sans cette ligne, l'identité partagée (§2) n'aurait de passions à
    // montrer que sur le profil visité — la seule surface qui les chargeait.
    // Elles sont filtrées ici, à l'entrée : `passionsPubliques` retire les
    // passions archivées, qui vivent dans ce jsonb comme sauvegarde.
    passions: Array.isArray(p.passions) ? passionsPubliques(p.passions) : undefined,
    bio: p.bio || "",
    // ⚠️ UN PROFIL RÉEL N'EST PAS UN PERSONNAGE DE DÉMONSTRATION (2026-09-15).
    // Ce cache vit dans `state.seed.users`, le MÊME tableau que les 29 comptes
    // fabriqués par `buildSeed`. `_estConvDemo` (app-04) y cherchait « un
    // interlocuteur du socle » : dès qu'un vrai membre y était mis en cache —
    // profil visité, fil chargé, story lue — écrire dans SA conversation rendait
    // « Conversation de démonstration » et n'envoyait rien. Mesuré sur le
    // staging (TCI-01, scénario « texte + vocal ») : le message n'existait ni en
    // local ni en base. `distant: true` est le discriminant ; il survit à la
    // fusion `{ ...ancien, ...entry }` ci-dessous, et une entrée de `buildSeed`
    // ne le porte jamais.
    distant: true,
  };
  const i = state.seed.users.findIndex(u => u.id === p.id);
  if (i >= 0) {
    const champs = { username: "name", handle: "handle", color: "avatar", emoji: "profileEmoji", avatar_url: "photoUrl", passion_id: "passion", passions: "passions", bio: "bio" };
    Object.keys(champs).forEach(function (champ) {
      if (!Object.prototype.hasOwnProperty.call(p, champ)) entry[champs[champ]] = state.seed.users[i][champs[champ]];
    });
  }
  if (i >= 0) state.seed.users[i] = { ...state.seed.users[i], ...entry };
  else state.seed.users.push(entry);
}

// ⚠️ LE PROFIL DE REMPLISSAGE N'EST PAS UNE PASSION D'ÉCRITURE (2026-09-22).
// `boot()` rebase déjà `currentProfileId` hors du remplissage, mais il ne le
// fait que sur SA branche (serveur sans profil) : un état relu depuis
// `localStorage` — le cas ordinaire — garde l'identifiant tel quel, et il
// désignait `profiles[0]`, c'est-à-dire le remplissage lui-même. Or
// `passionsVivantes()` (app-06) ne le peint plus : `#postPassion` n'en porte
// donc plus l'option, et publier se serait fait sous une passion absente du
// sélecteur, que le compte ne possède pas. La garde vit ici, à l'autorité que
// TOUS les appelants consultent, plutôt qu'à chaque point de lecture.
//
// ⚠️ Elle ne PERSISTE rien : c'est une lecture, et un point d'écriture
// (`switchToProfile`, `ajouterPassionAuCompte`, `archiverPassion`) reste le
// seul endroit qui déplace `currentProfileId`. Le repli est intact pour un
// compte qui n'a QUE son remplissage : sans vraie passion, on le rend.
function currentProfile() {
  const liste = (state.user && state.user.profiles) || [];
  const p = liste.find(x => x && x.id === state.user.currentProfileId);
  if (p && p._parDefaut) {
    const vraie = liste.find(x => x && !x.archived && !x._parDefaut);
    if (vraie) return vraie;
  }
  return p || liste[0];
}

// ===== IDENTITÉ D'EXPÉDITEUR PAR MESSAGE =====
// La table `profiles` n'a qu'UNE ligne par compte (id = MY_UID) : le destinataire
// dérive le nom de l'expéditeur de cette ligne. Or l'utilisateur peut écrire
// depuis plusieurs profils/personas locaux (ex. « ben123 » alors que le compte
// s'appelle « benjamin »). On attache donc l'identité du PROFIL ACTIF à chaque
// message sortant pour que le destinataire voie le bon profil, sans dépendre de
// la ligne `profiles` partagée. Champs courts pour limiter la taille en DB.
function _msgSenderMeta() {
  try {
    var prof = currentProfile() || {};
    var g = (state.user && state.user.general) || {};
    // Identité d'expéditeur CENTRALISÉE : on envoie le pseudo général (un seul
    // nom public pour toutes les passions), pas le nom du profil-passion actif.
    var _isDefaultName = function(n) { return !n || n === "Passionné" || n === "Profil"; };
    var _n = [g.username, (state.user && state.user.name), prof.name].find(function(x){ return !_isDefaultName(x); }) || "Profil";
    return {
      n: _n,
      e: prof.emoji || "✨",
      c: prof.color || "#8b5cf6",
      pid: (state.user && state.user.currentProfileId) || null,
      ph: (typeof g.avatarPhoto === "string" && /^https?:\/\//.test(g.avatarPhoto)) ? g.avatarPhoto : null,
    };
  } catch (e) { return null; }
}

// Injecte l'identité de l'expéditeur dans le `content` d'un message sortant.
// - content déjà JSON (média/gif/doc/location) → ajoute le champ `sp`
// - texte brut → enveloppe en {type:"text", text, sp}
// Décodé côté réception par applyMsgContentData() (champ `sp`).
function _withSenderMeta(content) {
  var sp = _msgSenderMeta();
  if (!sp) return content;
  if (typeof content === "string" && content.trim().charAt(0) === "{") {
    try { var d = JSON.parse(content); if (d && d.type) { d.sp = sp; return JSON.stringify(d); } } catch (e) {}
  }
  return JSON.stringify({ type: "text", text: (content == null ? "" : String(content)), sp: sp });
}

// Prix d'une activité, en euros. Seule fonction autorisée à écrire un prix à
// l'écran : elle tient le cas « gratuit » (0, vide, absent, non numérique) et
// évite les décimales inutiles — « 12 € », mais « 12,50 € » quand il y en a.
// ⚠️ ADR-009 : les prix étaient libellés en Passia (💎) tant que l'économie
// interne existait. Un prix est désormais une somme RÉELLE en euros ; ne jamais
// y remettre de jeton interne, et ne jamais concaténer « + " €" » à la main —
// c'est ce qui laissait passer « 12.5 € » et « NaN € ».
function fmtEventPrice(price) {
  const n = Number(price);
  if (price === null || price === undefined || price === "" || !isFinite(n) || n <= 0) return "Gratuit";
  const txt = Number.isInteger(n) ? String(n) : n.toFixed(2).replace(".", ",");
  return txt + "\u00a0€";
}

// ======== TOAST ========
// LOT-17 (audit UX/UI du 2026-11-10, TRA-C02) : un ÉCHEC ne se peint plus du
// violet de la réussite — 74 des 85 libellés d'échec partaient sans type. Le
// composant reconnaît désormais un échec à ses mots et le passe en « warning »
// (couleur AA déjà vérifiée) ; un type explicite reste toujours souverain.
const TOAST_ECHEC_RE = /(impossible|non enregistr|r[ée]essaie|[ée]chou|refus|erreur|introuvable|indisponible|pas pu|n'a pas|⚠️|❌)/i;
function typeToast(msg, type) {
  if ((!type || type === "info") && TOAST_ECHEC_RE.test(String(msg || ""))) return "warning";
  return type || "info";
}
// TRA-C02 : la durée suit la longueur — 60 ms par caractère, entre 3 et 8 s.
function dureeToast(msg, cliquable) {
  const n = String(msg || "").length;
  return Math.min(8000, Math.max(cliquable ? 6000 : 3000, n * 60));
}
// LOT-44 (audit UX/UI du 2026-11-10, TRA-C24) : cinquante libellés de toast
// commençaient par un emoji de FONCTION (⚠️ ✅ ❌ 🔕 📌…), souvent seul porteur de
// leur nature. La nature passe par le TYPE (couleur, role=alert), l'emoji de
// tête est retiré à l'affichage ; ✅ / ⚠️ / ❌ donnent le type quand l'appelant
// n'en a pas donné. Les emojis de CONTENU (🎉, une passion) restent.
const TOAST_EMOJI_TETE = /^(?:⚠️|⚠|❌|✅|✔️|✔|✓|🔕|🔔|📩|📌|🎨|👁️|👁|🚫|💾|📦|🔗|📋|🗑️|🗑|🔍|🔄|⏳|🕓|ℹ️|📤|📥|✏️|🖼️)\s*/u;
function texteToast(msg) {
  const s = String(msg == null ? "" : msg);
  const sans = s.replace(TOAST_EMOJI_TETE, "");
  return sans.trim() ? sans : s;
}
function toast(msg, type = "info", onClick = null) {
  const stack = $("#toastStack");
  const t = document.createElement("div");
  type = typeToast(msg, type);
  if (type === "info") {
    const tete = String(msg || "");
    if (/^(?:✅|✔️|✔|✓)/u.test(tete)) type = "success";
    else if (/^(?:⚠️|⚠)/u.test(tete)) type = "warning";
    else if (/^❌/u.test(tete)) type = "error";
  }
  t.className = "toast " + (type || "");
  if (type === "warning" || type === "error") t.setAttribute("role", "alert");
  t.textContent = texteToast(msg);
  if (typeof onClick === "function") {
    t.classList.add("clickable");
    t.setAttribute("role", "button");
    t.addEventListener("click", () => { t.remove(); try { onClick(); } catch (e) {} });
  }
  stack.appendChild(t);
  // Les toasts cliquables restent un peu plus longtemps pour laisser le temps de cliquer.
  setTimeout(() => t.remove(), dureeToast(msg, !!onClick));
  // Rendu : l'appelant d'un toast « en cours » peut le retirer dès le verdict
  // (LOT-1, CRE-C04 : « Publication en cours… » restait affiché à côté du refus).
  return t;
}

// ======== RÉCOMPENSES — RETIRÉES (ADR-009) ========
// Le Wallet, les points, les rangs et les Passia sont sortis du cœur produit.
// `grantReward`, `awardLikeReceived`, `rewardToast`, `rankOf` et `checkRankUp`
// ont été supprimés avec l'intégralité de leurs sites d'appel : publier,
// commenter, aimer, rejoindre un événement ou créer un profil ne rapporte plus
// rien. Ne PAS réintroduire d'économie interne sans rouvrir l'ADR-009.

