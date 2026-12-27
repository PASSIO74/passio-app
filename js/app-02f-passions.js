// ══════════════════════════════════════════════════════════════════════════
// SÉLECTIONS DU FIL — « Suivis », passions et envies, en OU INCLUSIF
// ──────────────────────────────────────────────────────────────────────────
// ⚠️ CE QUI CHANGE PAR RAPPORT À ADR-010, et pourquoi. ADR-010 avait posé deux
// VUES EXCLUSIVES : « Accueil » (union passions + suivis) et « Suivis » (rien
// d'autre). Toucher une passion quittait « Suivis », et allumer « Suivis »
// grisait les passions — la contradiction était rendue impossible plutôt
// qu'affichée. La refonte multi-passion remplace cette exclusivité par une
// SÉLECTION ADDITIVE : « Suivis » est un critère au même titre qu'une passion
// ou qu'une envie, et il reste coché pendant qu'on en ajoute d'autres.
//
// Une publication entre dans le fil si elle satisfait AU MOINS UN critère coché :
//     auteur suivi   OU   passion cochée   OU   envie cochée
// Les résultats sont fondus dans UNE liste, dédupliquée par `p.id`, puis classés
// par le moteur existant (`rankFeedPosts` / bonus d'intention). Aucune section
// par source, par passion ni par envie.
//
// ⚠️ CE QUI NE REVIENT PAS EN ARRIÈRE — la persistance. L'ancienne bascule
// `_showFollowingFeed` était une variable de portée script jamais écrite : elle
// repartait à `false` à chaque ouverture, donc suivre quelqu'un n'avait aucun
// effet durable. « Suivis » vit désormais dans `state.feedFollowingOn`,
// sauvegardé, et les deux anciennes vues s'y migrent à `true` (loadState).
//
// ⚠️ Ces sélections sont un état de LECTURE. Elles ne touchent jamais à la
// passion de publication (`currentProfileId`) — cf. ADR-010, décision 6.
// ══════════════════════════════════════════════════════════════════════════
// LA BULLE DE PASSION — UN SEUL COMPOSANT, DEUX SURFACES
// ──────────────────────────────────────────────────────────────────────────
// Le Fil (multi-sélection) et le Profil (choix unique) affichent désormais la
// MÊME bulle : mêmes classes `.profile-tile*`, donc mêmes dimensions, mêmes
// espacements, mêmes états visuels. C'est une exigence de la refonte
// multi-passion (§1 et §7), et c'est aussi une leçon de ce dépôt : les deux
// tables de libellés de mood, puis les deux écrans de profil, avaient divergé
// parce que chacun portait sa copie du rendu.
//
// Le rail reçoit des clés de commande et des arguments distincts du code.
// Le seul cas sans argument est la désélection du profil (valeur null).
function _attributsTuilePassion(o) {
  if (o.action !== "feedPassion" && o.action !== "profilePassion" && o.action !== "visitedPassion") return "";
  return ' data-tuile-action="' + o.action + '"' +
    (o.arg == null ? "" : ' data-tuile-valeur="' + escapeHtml(String(o.arg)) + '"');
}

function _choisirTuilePassion() {
  var valeur = this.getAttribute("data-tuile-valeur");
  switch (this.dataset.tuileAction) {
    case "feedPassion": toggleProfileFilter(valeur || ""); break;
    case "profilePassion": setProfilePassion(valeur); break;
    case "visitedPassion": setVisitedPassion(valeur || ""); break;
  }
}

function _erreurImageTuile() {
  var repli = this.getAttribute("data-image-secours");
  if (repli && repli !== "#" && !this.dataset.repli) {
    this.dataset.repli = "1";
    this.src = repli;
    return;
  }
  this.removeEventListener("error", _erreurImageTuile);
  this.style.visibility = "hidden";
}

function lierTuilesPassion(rail) {
  if (!rail) return;
  rail.querySelectorAll(":scope > .profile-tile").forEach(function (tuile) {
    if (tuile.hasAttribute("data-tuile-action")) tuile.addEventListener("click", _choisirTuilePassion);
    var photo = tuile.querySelector(".profile-tile-avatar > img.profile-tile-photo");
    if (!photo || photo._passioPhotoLiee) return;
    photo._passioPhotoLiee = true;
    photo.addEventListener("error", _erreurImageTuile);
    // Une image du relais privé peut ne pas avoir encore de src.
    if (photo.hasAttribute("src") && photo.complete && !photo.naturalWidth) _erreurImageTuile.call(photo);
  });
}

// ⚠️ PAS D'ACTIVATION CLAVIER ICI, ET C'EST DÉLIBÉRÉ (mesuré le 2026-08-31).
// Une bulle est un `<div role="button" tabindex="0">`, donc Entrée et Espace
// doivent l'activer — mais `app-08` porte DÉJÀ un délégué générique qui active
// tout `[role="button"]` non natif, et il est le bon endroit pour ça. Ajouter
// ici un second écouteur produisait DEUX activations pour une touche.
//
// Tant que le geste était une AFFECTATION (`filtre = 'pp_pod'`), la répétition
// était idempotente et invisible ; devenue une BASCULE avec la multisélection,
// elle s'annulait — la touche ne faisait plus rien du tout, sans la moindre
// erreur. Le délégué d'app-08 documente exactement ce piège à propos des
// `.nav-item`, qu'il exclut « pour ne pas activer deux fois ».
//
// Règle générale : ne jamais ajouter d'activation clavier pour un `role="button"`
// dans ce dépôt — elle existe, une fois, dans `app-08`.

function passionTileHTML(o) {
  o = o || {};
  var emoji = String(o.emoji || "✨");
  var label = String(o.label || "Passion");
  var selected = !!o.selected;
  var dimmed = !!o.dimmed;
  // ⚠️ UNE VIGNETTE QUI NE CHARGE PAS S'EFFACE (2026-11-10). Sans `onerror`, une
  // image en échec (hors ligne, relais d'images en panne, bloqueur de contenu)
  // laissait l'icône « image cassée » du navigateur et le texte alternatif
  // tronqué dans chaque bulle — la première rangée du fil et l'en-tête du
  // profil. Effacée, la bulle garde son fond. Avec
  // `fallbackUrl`, on l'essaie d'abord, UNE fois (`data-repli`) : une image de
  // repli elle-même en échec ne boucle pas.
  // ⚠️ `visibility`, JAMAIS `display` : `display` reste l'autorité de la MISE EN
  // PAGE (le lot UI-7 vérifie que la bulle porte une vignette et non le glyphe) ;
  // un échec de chargement n'est pas une décision de mise en page. Mesuré : avec
  // `display: none`, `ui-v7-lot` §3 lisait « pas de vignette » là où seule
  // l'image de démonstration manquait (404 hors Netlify).
  var secours = o.fallbackUrl ? ' data-image-secours="' + safeUrlAttr(o.fallbackUrl) + '"' : "";
  var avatarContent = o.photoUrl
    ? '<img loading="lazy" decoding="async" class="profile-tile-photo" ' + passioMediaProteges.attributImage(passioThumb(o.photoUrl, 192)) + '="' + safeUrlAttr(passioThumb(o.photoUrl, 192)) + '" alt="' + escapeHtml(label) + '"'
      + secours
      + '/>'
      + '<span class="profile-tile-glyph" aria-hidden="true">' + escapeHtml(emoji) + '</span>'
    : escapeHtml(emoji) + '<span class="profile-tile-glyph" aria-hidden="true">' + escapeHtml(emoji) + '</span>';
  // ⚠️ PLUS DE PASTILLE D'EMOJI SUR LA PHOTO (Benjamin, 2026-12-01 : « supprime
  // les petites icônes dans les onglets de passion »). La bulle à photo ne porte
  // plus le rond blanc `.profile-tile-emoji-badge` en bas à droite, ni au Fil ni
  // au Profil ; la classe est partie avec ses trois règles CSS.
  // ⚠️ PLUS DE PASTILLE CHIFFRÉE (Benjamin, 2026-11-13 : « supprime les chiffres
  // sur les onglets de passion »). La bulle n'annonce plus de nombre de
  // publications, ni au Fil ni au Profil : `o.count` est ignoré, et la classe
  // `.profile-tile-count` est partie avec ses règles CSS.
  return '<div class="profile-tile ' + (selected ? "active" : "") + '"'
    + _attributsTuilePassion(o)
    + ' title="' + escapeHtml(o.title || label) + '"'
    // Cle d'identification de la bulle, pour la resynchronisation et les tests.
    // Le neutre « Toutes » porte la chaine vide, comme la selection qu'il pose.
    + (o.tileKey === undefined ? "" : ' data-passion-tile="' + escapeHtml(String(o.tileKey)) + '"')
    + ' role="button" tabindex="0" aria-pressed="' + (selected ? "true" : "false") + '"'
    + ' style="opacity:' + (dimmed ? "0.3" : "1") + ';transform:' + (selected ? "scale(1.07)" : "scale(1)") + ';transition:all 0.2s;">'
    + '<div class="profile-tile-avatar" style="position:relative;' + (o.photoUrl ? "overflow:hidden;" : "") + (o.avatarStyle || "") + '">'
    + avatarContent + '</div>'
    // ⚠️ GRAISSE CONSTANTE, cochée ou non (2026-12-01). Le titre revient à la
    // ligne en entier (styles.css, `.profile-tile-label`) : passer de 600 à 800
    // au toucher élargissait le texte et REDÉCOUPAIT 3 à 4 % des titres —
    // « Gymnastique » tenait sur sa ligne du Fil et devenait « Gymnas-tique »,
    // et le rail sautait d'une ligne sous le doigt. L'accent de la bulle cochée
    // vient de la classe `active` (couleur + trait `-webkit-text-stroke`, qui
    // épaissit le dessin sans toucher aux métriques), de l'anneau et du scale.
    + '<div class="profile-tile-label" style="font-weight:600;color:' + (selected ? "var(--accent)" : "") + ';">'
    + escapeHtml(label) + '</div>'
    + '</div>';
}

// ── LA TUILE « SUIVIS » EST RELIÉE PAR ÉCOUTEURS FIXES (2026-12-26) ─────────
// Elle ne porte plus de script en attribut : `renderProfileStrip` (app-06)
// appelle cette fonction après CHAQUE passage, que le rail ait été reconstruit
// ou réutilisé tel quel par son garde `_lastHtml`. Le drapeau posé sur le nœud
// empêche une seconde liaison sur une tuile réutilisée ; une tuile neuve
// (rail reconstruit) n'a pas le drapeau et reçoit les siens.
// Clavier : la tuile garde `role="button"` et `tabindex="0"` ; Entrée et
// Espace passent par le délégué unique d'app-08, qui déclenche un clic — donc
// cet écouteur, une seule fois. Aucun écouteur clavier ici (voir plus haut).
// Photo : cette tuile n'a pas d'image de secours, une image en échec est
// seulement masquée par `visibility`, comme pour les autres tuiles.
function lierTuileSuivis(rail) {
  if (!rail || !rail.querySelector) return null;
  var tuile = rail.querySelector(':scope > [data-passion-tile="__suivis__"]');
  if (!tuile || tuile._passioSuivisLie) return tuile;
  tuile._passioSuivisLie = true;
  tuile.addEventListener("click", function () { toggleFeedFollowing(); });
  return tuile;
}

// ⚠️ `passionChipHTML` A VÉCU ICI LE 2026-09-02, ET SEULEMENT CE JOUR-LÀ. Elle
// rendait le rail du profil en pastilles de texte (emoji · libellé · décompte),
// sur une lecture trop littérale de « enlève les onglets ronds violets sous le
// pseudo des passions, c'est trop gros trop visible ; tu mets juste les passions
// en question, fin élégant » : Benjamin visait la LIGNE DE TITRES de la carte
// d'identité, qui répétait les mêmes mots 5 px plus haut. Verdict le soir même :
// « sur le profil remets les bulles rondes comme avant, pas de rangée de
// passions ovale. » La ligne de titres reste retirée, la bulle revient, et la
// fonction part avec ses règles CSS plutôt que de survivre sans appelant.
//
// Ce qu'il faut en retenir avant de refaire une pastille : le Fil et le Profil
// affichent la MÊME bulle (`passionTileHTML` ci-dessus), c'est une exigence de
// la refonte multi-passion (§1 et §7) et une leçon de ce dépôt — les deux tables
// de libellés de mood, puis les deux écrans de profil, ont divergé parce que
// chacun portait sa copie du rendu.

// ── LE RAIL DE PASSIONS EST COULISSANT — GARDER SA POSITION ───────────────
// Depuis le 2026-09-02 les bulles ont une largeur FIXE : la rangée déborde et
// se fait défiler au doigt (`.profile-strip { overflow-x: auto }`). Réécrire
// `innerHTML` remet alors `scrollLeft` à ZÉRO — et la bulle qu'on venait de
// toucher tout à droite sortait de l'écran à l'instant même où elle s'allumait,
// puisque cocher une passion change le HTML du rail et le fait reconstruire.
//
// Tout point qui réécrit un `.profile-strip` passe donc par ici plutôt que
// d'écrire `innerHTML` directement. La position est reposée SYNCHRONEMENT :
// le navigateur calcule la mise en page à la demande sur l'affectation, donc
// rien ne clignote, et une rangée devenue plus courte se borne d'elle-même.
function ecrireRailCoulissant(rail, html) {
  if (!rail) return;
  var x = rail.scrollLeft || 0;
  rail.innerHTML = html;
  lierTuilesPassion(rail);
  if (x > 0) { try { rail.scrollLeft = x; } catch (e) {} }
}

// ══════════════════════════════════════════════════════════════════════════
// LA PHOTO D'UNE PASSION EST PARTAGÉE (2026-12-02)
// ──────────────────────────────────────────────────────────────────────────
// Demande de Benjamin : « associer une photo à une bulle et que tout le monde
// voie la même » ; « toutes les passions ont une photo représentative ».
// Avant : la bulle montrait la photo PERSONNELLE de chacun (`prof.photoUrl`) —
// la même passion changeait de visage d'un profil à l'autre.
//
// UNE SEULE AUTORITÉ, `passionPhotoPartagee(id)`, dans cet ordre :
//   ① la photo posée EN BASE (`passions.photo_url`) : par le CRÉATEUR d'une
//      passion créée dans l'app, ou par un ÉDITEUR (remplacement) ;
//   ② l'image du CATALOGUE, servie par PASSIO : img/passions/<id>.webp
//      (5 001 passions, Wikimedia Commons sous licence libre — crédits dans
//      data/passions-photos-credits.json). Jamais une adresse tierce : l'IP du
//      visiteur ne part chez personne (même règle que /demo/, G-03) ;
//   ③ rien (null) pour une passion CRÉÉE sans photo : la bulle garde son emoji.
//
// La photo PERSONNELLE n'est plus lue par une bulle ; la personnalisation de
// chacun passe par la photo de FOND de sa carte passion, qui reste à lui.
//
// ⚠️ ÉCRITURE : jamais directe (`passions` n'a qu'une policy SELECT) — la RPC
// `definir_photo_passion` vérifie le droit ET la forme de l'URL côté serveur.
// `peutChangerPhotoPassion` ne fait que décider d'AFFICHER le 📷.
//
// Coupure : localStorage.passio_photo_passion_partagee_v1 = "0" (ou
// window.PASSIO_PHOTO_PASSION_PARTAGEE = false) — la bulle retrouve la photo
// personnelle puis l'illustration du socle, comme avant.
// ══════════════════════════════════════════════════════════════════════════
var CLE_PHOTOS_PASSIONS = "passio_passion_photos_v1";
var _photosPassionsServeur = (function () {
  try {
    var d = JSON.parse(localStorage.getItem(CLE_PHOTOS_PASSIONS) || "null");
    return (d && typeof d === "object" && d.p && typeof d.p === "object") ? d.p : {};
  } catch (e) { return {}; }
})();
var _editeurPhotosPassions = false;

function photoPassionPartageeActive() {
  try { if (window.PASSIO_PHOTO_PASSION_PARTAGEE === false) return false; } catch (e) {}
  try { if (localStorage.getItem("passio_photo_passion_partagee_v1") === "0") return false; } catch (e) {}
  return true;
}

// Une URL de photo partagée n'est acceptée QUE sous ces deux formes — la même
// règle que la RPC, relue ici parce que le cache local peut avoir été écrit
// par n'importe quel script de la page.
function _photoPassionUrlValide(u) {
  if (typeof u !== "string" || !u) return false;
  if (/^data:image\/[a-z0-9.+-]+;base64,/i.test(u)) return true;   // aperçu optimiste, jamais envoyé
  if (/^\/img\/passions\/[a-z0-9-]{1,80}\.webp$/.test(u)) return true;
  // Hôte ÉPINGLÉ aux projets de PASSIO : un projet Supabase tiers servirait le
  // même chemin hors de toute modération (revue de sécurité du 2026-12-02).
  return /^https:\/\/(njkiyoklssvefstljemx|fcksxofaelcdmmifnwjo)\.supabase\.co\/storage\/v1\/object\/public\/content\/passion_photos\/[0-9a-f-]{36}\/[A-Za-z0-9._-]{1,120}$/.test(u);
}
function _photoPassionAbsolue(u) {
  if (u.charAt(0) !== "/") return u;
  var origine = (typeof location !== "undefined" && /^https?:/.test(String(location.origin))) ? location.origin : "";
  return origine ? origine + u : null;
}

function passionPhotoPartagee(passionId) {
  if (typeof passionId !== "string" || !/^[a-z0-9-]{1,80}$/.test(passionId)) return null;
  var s = _photosPassionsServeur[passionId];
  if (s && typeof s === "object") {
    if (_photoPassionUrlValide(s.u)) return _photoPassionAbsolue(s.u);
    if (s.c) return null;   // ③ passion créée dans l'app, sans photo : l'emoji
  }
  return _photoPassionAbsolue("/img/passions/" + passionId + ".webp");   // ②
}

// La photo d'une BULLE : la photo partagée, ou — coupure posée — l'ancien ordre
// (photo personnelle, puis illustration du socle).
function photoBullePassion(passionId, profil, meta) {
  if (photoPassionPartageeActive()) return passionPhotoPartagee(passionId);
  return (profil && (profil.photoUrl || profil.photo)) || passionPhotoUrlSocle(meta);
}

// La photo d'une CARTE ou d'un aperçu, en calque PAR-DESSUS l'emoji : si
// l'image manque (pas encore produite, réseau), elle se retire et l'emoji
// reste visible. En `background:` sur l'avatar, un 404 laissait un disque vide,
// sans photo ni emoji (revue du 2026-12-02).
// Pas d'attribut `onerror` (script inline, refusé par la politique) : `error` ne
// bouillonne pas, il est donc lu en CAPTURE sur le document, écouteur posé UNE
// fois, et ne retire que l'`img.passion-photo-calque` défaillante elle-même.
function photoPassionCalque(url) {
  if (!url || safeUrlAttr(passioThumb(url, 192)) === "#") return "";
  if (typeof document !== "undefined" && !document._passioCalqueErreur) {
    document._passioCalqueErreur = true;
    document.addEventListener("error", function (ev) {
      var cible = ev && ev.target;
      if (cible && cible.tagName === "IMG" && cible.classList && cible.classList.contains("passion-photo-calque")) cible.remove();
    }, true);
  }
  return '<img class="passion-photo-calque" src="' + safeUrlAttr(passioThumb(url, 192)) + '" alt="" loading="lazy" decoding="async"'
    + ' style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;border-radius:inherit;"/>';
}

// Qui voit le 📷 : le créateur d'une passion créée dans l'app, ou un éditeur.
function peutChangerPhotoPassion(passionId) {
  if (!photoPassionPartageeActive() || !passionId) return false;
  try { if (typeof _compteAuthReel === "function" && !_compteAuthReel()) return false; } catch (e) { return false; }
  if (_editeurPhotosPassions) return true;
  // ⚠️ JAMAIS `_passionsCreees` : ce Set dit « publiable », pas « à moi » —
  // `passionResolue` (passions-flat) y inscrit aussi une passion EXISTANTE rendue
  // sur un doublon ou un alias (revue du 2026-12-02). Seul le créateur réel compte.
  var s = _photosPassionsServeur[passionId];
  return !!(s && s.c && s.c === MY_UID);
}

// Une passion que CE compte vient de CRÉER (`creer_passion`, création effective) :
// sans photo tant qu'il n'en pose pas une, et le 📷 est à lui — sans attendre le
// prochain `chargerPhotosPassions`. Appelée par passions-flat.js.
function noterPassionCreeeParMoi(passionId) {
  if (typeof passionId !== "string" || !passionId) return;
  try { if (typeof _compteAuthReel === "function" && !_compteAuthReel()) return; } catch (e) { return; }
  var s = _photosPassionsServeur[passionId] || {};
  _photosPassionsServeur[passionId] = { u: s.u || null, c: MY_UID };
  _enregistrerPhotosPassions();
}

// Le 📷 d'une carte passion : sous la photo partagée, à qui peut la changer ;
// sous la coupure, à tout le monde (c'est alors sa photo personnelle).
function badgePhotoPassionVisible(passionId) {
  return !photoPassionPartageeActive() || peutChangerPhotoPassion(passionId);
}

function _enregistrerPhotosPassions() {
  // L'aperçu optimiste (`data:`) n'est JAMAIS persisté : un onglet fermé pendant
  // l'envoi le laisserait passer pour la photo partagée, et 480 px en base64
  // pèsent sur le quota du localStorage.
  var copie = {};
  Object.keys(_photosPassionsServeur).forEach(function (id) {
    var s = _photosPassionsServeur[id] || {};
    copie[id] = { u: (typeof s.u === "string" && s.u.indexOf("data:") === 0) ? null : (s.u || null), c: s.c || null };
  });
  try { localStorage.setItem(CLE_PHOTOS_PASSIONS, JSON.stringify({ t: Date.now(), p: copie })); } catch (e) {}
}

// Pose (ou retire) localement la photo partagée d'une passion et repeint les
// bulles. Appelée par le changement de photo (aperçu, puis URL confirmée).
function poserPhotoPassionLocale(passionId, url) {
  if (!passionId) return;
  var s = _photosPassionsServeur[passionId] || {};
  _photosPassionsServeur[passionId] = { u: url || null, c: s.c || null };
  _enregistrerPhotosPassions();
  repeindreBullesPassions();
}

function repeindreBullesPassions() {
  try { window._feedDomSig = null; } catch (e) {}
  try { if (typeof renderProfileStrip === "function") renderProfileStrip(); } catch (e) {}
  try { if (typeof renderProfilePassionRail === "function") renderProfilePassionRail(); } catch (e) {}
  try {
    var ecran = document.getElementById("screen-profiles");
    if (ecran && ecran.classList.contains("active") && typeof renderProfilesScreen === "function") renderProfilesScreen();
  } catch (e) {}
}

// Lit les photos posées en base (peu de lignes : passions créées dans l'app,
// et passions du catalogue dont un éditeur a remplacé l'image). Publique, donc
// lue aussi pour un visiteur — mais APRÈS le fil (bloc différé de `supaInit`).
// Le droit d'éditeur ne se lit que pour un COMPTE réel.
async function chargerPhotosPassions() {
  if (!photoPassionPartageeActive()) return false;
  if (typeof supa === "undefined" || !supa || !window._supaReal) return false;
  // PAGINÉ, ordonné : max-rows de PostgREST = 1 000 — au-delà, une page sans
  // `order` rendait un sous-ensemble arbitraire, différent à chaque lecture.
  var neuf = {}, PAS = 1000;
  for (var debut = 0; debut < 20000; debut += PAS) {
    var r = await supa.from("passions").select("id,photo_url,created_by")
      .or("photo_url.not.is.null,source.eq.user_suggested").order("id").range(debut, debut + PAS - 1);
    if (r && r.error) { try { diagLog("photos passions : " + (r.error.code || r.error.message)); } catch (e) {} return false; }
    var lignes = (r && r.data) || [];
    lignes.forEach(function (l) {
      if (!l || typeof l.id !== "string") return;
      neuf[l.id] = { u: _photoPassionUrlValide(l.photo_url) ? l.photo_url : null, c: l.created_by || null };
    });
    if (lignes.length < PAS) break;
  }
  // Un envoi EN COURS (aperçu `data:`) n'est pas effacé par une lecture qui
  // se termine pendant qu'il vole : l'URL finale le remplacera.
  Object.keys(_photosPassionsServeur).forEach(function (id) {
    var s = _photosPassionsServeur[id];
    if (s && typeof s.u === "string" && s.u.indexOf("data:") === 0) neuf[id] = { u: s.u, c: (neuf[id] && neuf[id].c) || s.c || null };
  });
  var change = JSON.stringify(neuf) !== JSON.stringify(_photosPassionsServeur);
  _photosPassionsServeur = neuf;
  _enregistrerPhotosPassions();
  try {
    if (typeof _compteAuthReel === "function" && _compteAuthReel()) {
      var e = await supa.from("passion_photo_editeurs").select("user_id").eq("user_id", MY_UID).limit(1);
      var avant = _editeurPhotosPassions;
      _editeurPhotosPassions = !!(e && !e.error && e.data && e.data.length);
      if (avant !== _editeurPhotosPassions) change = true;
    }
  } catch (e) {}
  if (change) repeindreBullesPassions();
  return true;
}

// L'URL de la photo d'illustration d'une passion du SOCLE (identifiant
// Unsplash) — ne sert plus qu'à la coupure de la photo partagée.
function passionPhotoUrlSocle(passionMeta) {
  var id = passionMeta && passionMeta.photo;
  return id ? imageDemo(id, "avatar") : null;
}
// L'illustration d'une passion, telle que toute surface doit l'afficher.
function passionPhotoUrl(passionMeta) {
  if (photoPassionPartageeActive() && passionMeta && passionMeta.id) {
    var u = passionPhotoPartagee(passionMeta.id);
    if (u) return u;
  }
  return passionPhotoUrlSocle(passionMeta);
}
// Plus de photo de repli chez un tiers (picsum) : une photo qui ne charge pas laisse l'emoji de la tuile.
function passionPhotoFallback(passionId) {
  return null;
}

function feedFollowingSelected() {
  try { return state ? state.feedFollowingOn !== false : true; } catch (e) { return true; }
}

// Repeint le fil après un changement de sélection. Facteur commun des trois
// familles de critères : sans lui, chacune redécouvrait l'invalidation du guard
// no-op et le retour en tête de liste.
function _feedSelectionChanged() {
  // ⚠️ Invalider le guard no-op AVANT de repeindre. `renderFeed` sort tôt quand
  // la signature est inchangée ET que la liste a des enfants — et le repli
  // d'exploration écrit dans `_feedDomSig` une signature d'une AUTRE forme
  // (« repli§… »), incomparable à la nôtre. Un changement de sélection est un
  // geste explicite : il doit toujours repeindre.
  try { window._feedDomSig = null; } catch (e) {}
  try { if (typeof syncFeedViewUi === "function") syncFeedViewUi(); } catch (e) {}
  try { if (typeof renderProfileStrip === "function") renderProfileStrip(); } catch (e) {}
  try { renderFeed(); } catch (e) {}
  try {
    var appMain = document.getElementById("appMain");
    if (appMain) setTimeout(function () { appMain.scrollTop = 0; }, 60);
  } catch (e) {}
}

function setFeedFollowing(on) {
  var v = !!on;
  try {
    if (state.feedFollowingOn === v) return v;
    state.feedFollowingOn = v;
    // `feedView` n'est plus lue par le rendu. On la fige sur « accueil » pour
    // qu'un client ANTÉRIEUR relisant ce blob montre l'union (un sur-ensemble)
    // plutôt que de rester bloqué sur l'ancienne vue « suivis » seule.
    state.feedView = "accueil";
    saveState();
  } catch (e) {}
  _feedSelectionChanged();
  return v;
}

function toggleFeedFollowing() {
  // Toucher « Suivis » quand il est le focus (appui long, app-06) rétablit la sélection d'avant.
  if (typeof _tapFocusFil === "function" && _tapFocusFil("__suivis__")) { try { toast("Sélection rétablie"); } catch (e) {} return feedFollowingSelected(); }
  return setFeedFollowing(!feedFollowingSelected());
}

// Compat : `setFeedView` reste appelable (liens anciens, tests, code en vol).
// Elle ne rend PLUS une vue exclusive — « suivis » coche simplement « Suivis ».
function setFeedView(vue) {
  setFeedFollowing(true);
  return (vue === "suivis") ? "suivis" : "accueil";
}

// Aligne l'interface sur la vue courante. Appelée à chaque `renderFeed` (le fil
// peut être repeint sans passer par `setFeedView` : boot, realtime, navigation).
//
// ⚠️ ELLE NE PILOTE PLUS DE COMMUTATEUR. La rangée « Accueil / Suivis » a été
// retirée le 2026-08-31 sur demande de Benjamin, après essai réel : elle coûtait
// une ligne de chrome en haut du Fil pour un choix que la tuile « Suivis » du
// rail exprime déjà. C'est `renderProfileStrip` (app-06) qui rend l'état de la
// vue, dans cette tuile.
//
// ⚠️ ELLE RESTE UTILE, et ce n'est pas une coquille vide : le bloc de passions
// était MASQUÉ en vue « Suivis » par la version précédente. Un compte qui a
// quitté l'application dans cet état porte encore `hidden` sur ce nœud au
// rechargement — l'attribut est dans le DOM servi, pas dans l'état. Sans cette
// remise à zéro, le rail resterait invisible pour toujours, tuile « Suivis »
// comprise : plus aucune commande pour en sortir. C'est le même piège que le
// filtre du Fil resté accroché à une passion archivée.
function syncFeedViewUi() {
  var bloc = document.getElementById("feedPassionsBlock");
  // On n'écrit QUE si la valeur change : ce nœud est dans #screen-feed, observé
  // par plusieurs lots UI, et une écriture inconditionnelle à chaque rendu
  // réveillerait leurs MutationObserver pour rien.
  if (bloc && bloc.hidden) bloc.hidden = false;
}

// ══════════════════════════════════════════════════════════════════════════
// LES PASSIONS DU FIL SONT CELLES DU COMPTE (2026-09-18)
// ──────────────────────────────────────────────────────────────────────────
// Rapport de Benjamin, deux captures à l'appui : le rail du Fil peignait
// « Suivis · Metallerie · Course à pied · Wakeboard · Ski freestyle · … », le
// Profil disait « 3 PASSIONS ». Mesuré en base sur le compte de la capture :
// `user.profiles` porte TROIS passions vivantes, `selectedFeedPassions` en
// porte SEPT — les quatre de trop sont les choix d'une exploration sans compte,
// migrés par `migrerPreferences` (js/first-run.js) comme INTÉRÊTS de fil,
// jamais devenus des passions du compte, et que rien ne bornait ensuite : le
// compte a ajouté ses trois passions au Profil, et le Fil les a EMPILÉES sur
// les quatre autres.
//
// La règle est celle que le dépôt écrit depuis le 2026-09-01 (passions-flat-ui :
// « le rail du Fil reste une commande de LECTURE — on y coche et décoche ce
// qu'on possède ; on acquiert au Profil ») : pour un COMPTE, les intérêts du
// Fil sont un SOUS-ENSEMBLE des passions qu'il possède. Un intérêt que le
// compte ne possède pas est une bulle de plus que le plafond n'a jamais
// accordée — et un Fil qui ne dit pas la même chose que le Profil.
//
// ⚠️ POUR UN VISITEUR, RIEN NE CHANGE. Il n'a pas de compte et choisit ses
// intérêts dans le panneau de première visite (`appliquerPrefs`) : ce sont
// EUX ses passions du moment, et `renderProfileStrip` (app-06) continue de
// les peindre sans profil (`_interet_…`). La borne ne vaut qu'avec un compte
// (`comptePassioReel()`, la SEULE définition du mot « compte ») qui possède
// au moins une passion vivante — un compte neuf SANS passion garde ses
// intérêts le temps que `migrerPreferences` les lui ATTACHE (c'est désormais
// ce qu'elle fait : les choix du visiteur deviennent les passions du compte,
// bornés par `PASSIONS_OFFERTES`).
//
// ⚠️ LA BORNE VIT DANS `setFeedPassions`, seul point d'écriture des intérêts,
// et nulle part ailleurs : posée à chaque porte, la prochaine porte
// l'oublierait (défaut déjà payé par `quickCreateProfile` et le Studio pour
// le plafond). `restoreFeedPassions` y passe au démarrage, donc un blob
// serveur qui porte encore des intérêts orphelins est assaini au premier
// rendu et re-persisté. `renderProfileStrip` ne rajoute rien à l'affichage
// pour un compte : les deux rails comptent les mêmes bulles par construction.
//
// ⚠️ `_parDefaut` EXCLU : le profil de remplissage fabriqué par `boot()`
// (« Musique ») n'est pas une possession — le compter ferait d'un compte
// neuf un compte « qui possède Musique », et la borne jetterait ses vrais
// choix. Même exclusion que `comptePossedeSesPassions` et `_comptePassionsServeur`.
function passionsPossedeesIds() {
  var out = [];
  try {
    var profils = (state && state.user && Array.isArray(state.user.profiles)) ? state.user.profiles : [];
    profils.forEach(function (p) {
      if (!p || typeof p.passion !== "string" || !p.passion) return;
      if (p.archived || p._parDefaut) return;
      if (out.indexOf(p.passion) < 0) out.push(p.passion);
    });
  } catch (e) {}
  return out;
}

function interetsBornesAuCompte() {
  try {
    if (typeof comptePassioReel !== "function" || !comptePassioReel()) return false;
    return passionsPossedeesIds().length > 0;
  } catch (e) { return false; }
}

function setFeedPassions(ids, opts) {
  var liste = Array.isArray(ids) ? ids.filter(function (x) { return typeof x === "string" && x; }) : [];
  // Dédup en conservant l'ordre de sélection : le premier choisi est le primaire.
  var vues = {}, propre = [];
  for (var i = 0; i < liste.length; i++) {
    if (!vues[liste[i]]) { vues[liste[i]] = 1; propre.push(liste[i]); }
  }
  // Les passions du fil sont celles du compte (bloc ci-dessus) : un compte
  // qui possède des passions ne peut pas en lire d'autres dans son Fil.
  if (interetsBornesAuCompte()) {
    var possedees = passionsPossedeesIds();
    propre = propre.filter(function (id) { return possedees.indexOf(id) >= 0; });
  }
  _activeFeedPassions = new Set(propre);
  try { state.selectedFeedPassions = propre.slice(); } catch (e) {}
  // Marqueur de migration explicite (spec §12). Dès qu'un écrit passe par ici,
  // le compte vit dans le nouveau modèle : `selectedFeedPassions` devient une
  // valeur, y compris quand elle est VIDE. Sans ce marqueur, une liste vide est
  // indiscernable d'une liste jamais renseignée, et restoreFeedPassions
  // « répare » un fil que l'utilisateur venait délibérément de vider.
  // L'amorçage depuis les profils passe `migration: true` pour ne pas se
  // marquer lui-même avant d'avoir tracé l'événement.
  try { if (!opts || opts.migration !== true) state.feedInterestsMigrated = true; } catch (e) {}
  if (!opts || opts.save !== false) { try { saveState(); } catch (e) {} }
  return propre;
}

// Restaure les intérêts persistés dans le Set runtime. Appelée au boot, sur TOUS
// les chemins de démarrage.
//
// Migration (spec §12) : un compte antérieur au lot Onboarding V2 n'a pas de
// `selectedFeedPassions` mais possède des profils passion. Sans amorçage, il
// retombe sur `nothingSelected` — c'est-à-dire l'écran « Choisis une passion »,
// fil VIDE (voir renderFeed : un Set vide ne veut pas dire « tout le fil »).
// On amorce donc depuis les passions uniques de ses profils. Aucun profil n'est
// supprimé ni modifié.
//
// ⚠️ Historique, à ne pas re-supprimer par erreur : cette migration a été
// retirée quelques heures le 2026-08-22 sur un MAUVAIS diagnostic. Elle faisait
// tomber profils-types.spec.js, et j'en avais conclu qu'elle « rétrécissait le
// fil des comptes existants ». Faux. La vraie cause était dans le test : il
// appelait toggleProfileFilter(passion) — une BASCULE — sur une passion que la
// migration venait justement d'activer, ce qui la DÉSACTIVAIT. Mesuré :
// passion publiée « musique », profil « musique ». Le test exprime désormais son
// intention (s'assurer que la passion est sélectionnée) au lieu de basculer.
function restoreFeedPassions() {
  var persistees = [];
  try { persistees = Array.isArray(state.selectedFeedPassions) ? state.selectedFeedPassions : []; } catch (e) {}
  if (persistees.length) {
    var bornees = setFeedPassions(persistees, { save: false });
    // La borne « les passions du fil sont celles du compte » a retiré des
    // intérêts que le compte ne possède pas : on persiste tout de suite, sinon
    // le blob `user_state` les rapporterait au prochain démarrage et sur
    // chaque autre appareil (c'est l'état mesuré en production le 2026-09-18).
    if (bornees.length !== persistees.length) { try { saveState(); } catch (e) {} }
    return bornees;
  }

  // ── Le vide VOULU n'est pas le vide JAMAIS RENSEIGNÉ (spec §12) ────────────
  //
  // « Ne pas [migrer] si l'utilisateur a explicitement vidé ses filtres dans le
  // nouveau modèle : d'où l'intérêt d'un marqueur de migration explicite. »
  //
  // Mesuré le 2026-08-23, avant ce garde : un utilisateur qui décochait sa
  // DERNIÈRE passion obtenait bien un fil vide… et la retrouvait cochée au
  // rechargement suivant, la migration prenant sa liste vide pour une absence
  // de données. Son choix était défait en silence, à chaque démarrage.
  var dejaMigre = false;
  try { dejaMigre = state.feedInterestsMigrated === true; } catch (e) {}
  if (dejaMigre) { _activeFeedPassions = new Set(); return []; }

  var profils = [];
  try { profils = (state.user && Array.isArray(state.user.profiles)) ? state.user.profiles : []; } catch (e) {}
  // ⚠️ LE PROFIL DE REMPLISSAGE N'AMORCE RIEN. `boot()` en fabrique un
  // (`allPassions()[0]` = « Musique ») pour tout compte dont le serveur ne rend
  // aucun profil, et le marque `_parDefaut`. L'amorcer ici recopiait son
  // identifiant dans `selectedFeedPassions` — où le marqueur ne survit pas,
  // puisque seul l'IDENTIFIANT voyage — et de là dans `user_state`. Le verdict
  // `_comptePassionsServeur` y voyait ensuite « ce compte a ses passions », et
  // les choix du visiteur étaient jetés : le défaut exact que `_parDefaut` ferme
  // sur les profils, rouvert par le seul chemin qui transporte le remplissage
  // d'un champ à l'autre (constat majeur de la revue du 2026-09-02).
  var depuisProfils = profils.filter(function (p) { return p && !p._parDefaut; })
                             .map(function (p) { return p && p.passion; })
                             .filter(function (x) { return typeof x === "string" && x; });
  if (!depuisProfils.length) { _activeFeedPassions = new Set(); return []; }

  var restaurees = setFeedPassions(depuisProfils, { migration: true });
  try {
    if (window.tel && tel.action) {
      tel.action("feed_interests_migrated", { n_interests: restaurees.length, source: "profiles" });
    }
  } catch (e) {}
  // La migration a eu lieu : elle ne doit plus jamais se rejouer sur ce compte.
  try { state.feedInterestsMigrated = true; saveState(); } catch (e) {}
  return restaurees;
}

function onbFinish() {
  if (selectedPassions.length === 0) {
    toast("Choisis au moins 1 passion.");
    return;
  }

  var v2 = onbV2Actif();
  var primaire = selectedPassions[0];

  // PROFILS — V2 : UN SEUL profil passion de départ (spec §6). Sélectionner trois
  // passions créait trois profils, soit une taxe d'identité imposée avant la
  // première valeur. Les autres passions restent des INTÉRÊTS de Fil ; l'utilisateur
  // crée un second profil plus tard, s'il en veut un.
  // ⚠️ DEPUIS LE 2026-09-18, CHAQUE PASSION CHOISIE DEVIENT UNE PASSION DU
  // COMPTE, dans la limite du plafond (`onbMaxPassions`, qui suit
  // `PASSIONS_OFFERTES`). La règle V2 d'origine — un seul profil, les autres
  // choix en simples intérêts — datait d'avant ADR-011 (identité centralisée :
  // une passion n'est plus un « profil » à remplir) et d'avant le plafond :
  // elle laissait un compte lire jusqu'à SEPT passions dans son Fil pendant
  // que son Profil en affichait UNE. Les passions du fil sont celles du compte.
  var passionsProfil = v2 ? selectedPassions.slice(0, onbMaxPassions()) : selectedPassions;
  state.user.profiles = passionsProfil.map(function (pid) {
    var p = passionById(pid);
    return {
      id: uid(),
      name: state.user.name,
      passion: pid,
      emoji: p.emoji,
      bio: "Profil " + p.label + " · Débutant·e passionné·e",
      color: p.color,
      createdAt: Date.now(),
    };
  });
  state.user.currentProfileId = state.user.profiles[0].id;

  // INTÉRÊTS DU FIL — V2 : les passions choisies alimentent le Fil IMMÉDIATEMENT.
  // L'ancien code faisait `_activeFeedPassions = new Set()` ici même, avec le
  // commentaire « pas de filtre par défaut après onboarding » : l'utilisateur
  // atterrissait donc sur un fil qui ignorait ses choix.
  if (v2) {
    // Les mêmes que les passions du compte, ni plus ni moins (borne
    // d'`setFeedPassions` comprise : `state.onboarded` n'est posé qu'après).
    setFeedPassions(passionsProfil, { save: false });
  } else {
    _activeFeedPassions = new Set();
  }
  state.onboarded = true;

  // ADR-009 : plus aucune récompense d'activation (`first_login`, `daily`).
  // Le chemin de repli suit désormais le parcours V2 sur ce point.

  saveState();

  // ACTIVATION — aucune donnée personnelle. Les noms de clés évitent la liste
  // noire PII de telemetry.js : « passion_count » et « primary_passion_id »,
  // demandés par la spec, percutent « pass » et seraient jetés en SILENCE.
  // scripts/audit-telemetry-keys.js verrouille ce point.
  try {
    if (window.tel && tel.action) {
      tel.action("signup_completed", { signup_method: "email", flag_v2: v2 });
      tel.action("passions_selected", {
        n_interests: passionsProfil.length,
        primary_id: primaire,
        starter_profiles: state.user.profiles.length,
        flag_v2: v2,
      });
    }
  } catch (e) {}

  document.getElementById("onboarding").classList.remove("active");
  document.getElementById("landing").classList.remove("active");
  try { renderEverything(); } catch(e) { console.warn("renderEverything error:", e); }
  document.body.classList.add("screen-feed-active");

  try {
    if (v2 && window.tel && tel.action) {
      tel.action("personalized_feed_viewed", { n_interests: passionsProfil.length, flag_v2: true });
    }
  } catch (e) {}

  try { if (typeof supaInit === "function") supaInit(); } catch(e) {}
  // Compte créé AVEC une session (rare depuis « Confirm email ») : l'onboarding
  // continue sans redémarrage, donc `boot` ne passera pas avant la prochaine
  // ouverture — l'invitation (app-06) s'applique ici.
  try {
    if (typeof appliquerInvitation === "function" && typeof _uidEstUnCompte === "function" && _uidEstUnCompte()
        && typeof supa !== "undefined" && supa && supa.auth && typeof supa.auth.getSession === "function") {
      supa.auth.getSession().then(function (r) {
        var s = r && r.data && r.data.session;
        if (s) {
          try { if (typeof reprendreInvitationActivite === "function") setTimeout(reprendreInvitationActivite, 0); } catch (e) {}
          return appliquerInvitation(s);
        }
      }).catch(function (e) { diagLog("invitation_onboarding", e && e.message); });
    }
  } catch (e) {}
  // Flush IMMÉDIAT des profils-passion vers user_state dès la fin de l'onboarding.
  // Sans ça, si l'utilisateur ferme l'app dans les 2.5s suivant le choix de ses
  // passions, le debounce n'a pas eu le temps de sauvegarder → profils perdus à
  // la prochaine connexion. supaInit appelle aussi supaLoadUserState qui peut faire
  // un save, mais on garantit ici un flush explicite en parallèle.
  setTimeout(function() {
    try { if (typeof supaSaveUserState === "function") supaSaveUserState(); } catch(e) {}
    // ⚠️ L'onboarding est une sauvegarde EXPLICITE du pseudo et des passions,
    // mais il ne propose AUCUN contrôle de confidentialité : il n'a donc rien à
    // dire sur `is_private`, et ne l'envoie pas. Écrire `false` « parce qu'on
    // enregistre » rendrait public un compte que la ligne minimale a créé privé.
    // Le caractère explicite d'une action ne rend pas tous ses champs autoritaires.
    try {
      if (typeof supaSavePublicProfile === "function") {
        var _g = (state.user && state.user.general) || {};
        supaSavePublicProfile({ username: _g.username, bio: _g.bio });
      }
      if (typeof supaSavePassionState === "function") supaSavePassionState();
    } catch(e) {}
  }, 800);

  // Pas de tour forcé en V2 (spec §8) : « le tour long actuel ne doit pas suivre
  // l'inscription, la compréhension doit venir du produit lui-même ».
  //
  // ⚠️ Ne PAS se contenter de sauter l'appel ici. Mesuré le 2026-08-23 : le tour
  // réapparaissait ~800 ms après l'entrée sur PASSIO. `launchTourSafe` a QUATRE
  // appelants (ici, exitLanding, exitLandingAsAuth, initApp) et les trois autres
  // sont gardés par `if (!state.tourSeen)`. Sauter le seul appel d'onbFinish
  // laissait donc le drapeau à false : le premier des trois autres à s'exécuter
  // relançait le tour. La règle §8 était contournée en une seconde.
  //
  // Poser le drapeau exprime la règle là où elle se décide, sans dépendre de
  // quel appelant gagne la course. Le tour reste lançable à la main (« Tour
  // démo »), il n'est plus imposé.
  //
  // ⚠️ ET CE N'EST PLUS ICI QUE LA RÈGLE SE DÉCIDE (2026-09-12). Depuis
  // « Confirm email », un compte neuf n'atteint JAMAIS `onbFinish` : `signUp` ne
  // rend pas de session, la personne revient par le lien de confirmation ou par
  // « Se connecter », `adopterCompteConnecte` purge `tourSeen` avec le reste de
  // l'état, et `initApp` (appelé par `emoji-misc.js` après `boot`) relançait le
  // tour historique par-dessus le Fil. La garde vit désormais dans
  // `launchTourSafe` (app-08), seul entonnoir des lancements AUTOMATIQUES.
  // Les deux lignes ci-dessous restent justes — elles n'ont simplement plus à
  // porter la règle à elles seules.
  if (v2) {
    state.tourSeen = true;
    try { saveState(); } catch (e) {}
  } else {
    launchTourSafe();
  }

  // ── PREMIÈRE VISITE : transfert du mode invité ───────────────────────────
  // Migre les préférences locales (passions, spécialités, envies, état du tour)
  // vers le compte qui vient d'exister, puis restaure l'écran et le contenu
  // consultés et RAPPELLE l'action demandée.
  //
  // ⚠️ ELLE NE REJOUE AUCUNE ACTION. Publier, envoyer un message ou inscrire à
  // une activité automatiquement après une création de compte serait un effet
  // externe que personne n'a confirmé. Inerte si aucune préférence d'invité
  // n'existe — donc sans effet sur le parcours historique.
  try { if (window.PassioFirstRun) PassioFirstRun.apresAuthentification(); } catch (e) {}
}

// Recherche un post par id dans TOUTES les sources : seed (démo), posts perso
// (userPosts) ET posts réseau Supabase (vrais utilisateurs). De nombreux
// handlers ne regardaient que seed + userPosts → impossible d'ouvrir/commenter/
// réagir sur un vrai post d'un autre compte, et les notifs de like ne partaient
// pas. Centralisé le 2026-06-17. Voir [[project_passio]].
// ⚠️ PRIORITÉ ≠ CELLE DU FIL. Un post publié vit SIMULTANÉMENT dans `userPosts`
// (copie locale conservée à la publication) et dans `supabasePosts` (copie serveur
// revenue au chargement). Cette fonction rend la copie LOCALE, tandis que
// `allFeedPosts` dédoublonne dans l'ordre seed → supabase → me et affiche donc la
// copie SERVEUR. Conséquence : MUTER l'objet rendu ici ne change rien à l'écran.
// Pour ÉCRIRE, passer par allPostCopies(id). Pour LIRE, c'est sans importance
// TANT QUE ce que le serveur rend est aussi recopié sur ma copie : `supaLoadPosts`
// y écrit `commentsTotal` et les réactions d'autrui (RV-39, 2026-11-05 — avant, la
// pastille d'une publication à moi ne montrait jamais une réaction lue du serveur),
// et le compte de « j'aime » (`_postLikeRecopierMesCopies`, app-03, 2026-12-11 —
// avant, la page d'une publication à moi restait à 0 malgré le « j'aime » d'autrui).
function findPostAnywhere(id) {
  return (state.seed.posts || []).find(p => p.id === id)
      || (state.userPosts || []).find(p => p.id === id)
      || (state.supabasePosts || []).find(p => p.id === id)
      || null;
}

// Toutes les copies d'un post portant cet id, à travers les trois sources. À
// utiliser dès qu'on MODIFIE un post : sinon la mutation atterrit sur une copie
// que le fil n'affiche pas (le ❤️ passait rouge, le compteur restait figé).
function allPostCopies(id) {
  var out = [];
  [state.seed && state.seed.posts, state.userPosts, state.supabasePosts].forEach(function (src) {
    (src || []).forEach(function (p) { if (p && p.id === id) out.push(p); });
  });
  return out;
}

// ══════════════════════════════════════════════════════════════════════════
// SUPPRESSIONS DURABLES — « pierres tombales » de publication (2026-09-01)
// ──────────────────────────────────────────────────────────────────────────
// Défaut réel, signalé après un essai de publication : les posts supprimés
// RESSORTAIENT tous dans le fil au moment de la publication suivante. Trois
// causes se cumulaient, et aucune ne pouvait être vue depuis l'écran :
//
//   ① `deletePost` ne retirait la publication que de `userPosts` et de
//      `seed.posts`. Ni `supabasePosts` (la copie SERVEUR du même post) ni
//      `window._feedExtraPosts` (le tampon anti-écrasement du rafraîchissement)
//      n'étaient touchés — or `startFeedRefreshLoop` fait
//      `state.supabasePosts = posts.concat(extra)` toutes les 60 s : une entrée
//      d'`extra` que le serveur ne renvoie plus est RÉINJECTÉE indéfiniment.
//   ② la suppression serveur partait en `.then(()=>{}).catch(()=>{})`, sans
//      lire `{ error }` NI compter les lignes touchées, et sans vérifier
//      `window._supaReal` : envoyée au stub noop (SDK pas encore chargé, réseau
//      coupé) elle rendait `{ data: [], error: null }` — un faux succès. La
//      ligne restait en base, et personne ne réessayait jamais.
//   ③ `publishPost` recopiait ENSUITE toute la page serveur dans
//      `state.seed.posts` : d'où la réapparition EN BLOC, exactement au moment
//      de la publication.
//
// La parade est une liste de suppressions, persistée dans l'état et
// synchronisée par le blob `user_state` (donc valable sur tous les appareils du
// compte) : quelle que soit la voie par laquelle une publication supprimée
// revient — page serveur, temps réel, blob de synchronisation périmé, file de
// pagination —, elle est écartée. Une suppression ne s'annule jamais : la
// fusion de deux listes est donc toujours une UNION, jamais un remplacement.
//
// ⚠️ Bornée à POSTS_SUPPRIMES_MAX : le blob `user_state` part EN ENTIER à
// chaque synchronisation (même raison que `passionSignals`). Les plus anciennes
// entrées sortent en premier — leur ligne a eu tout le temps d'être réellement
// effacée en base, et la file de suppression (app-04) garantit le rattrapage.
// ══════════════════════════════════════════════════════════════════════════
var POSTS_SUPPRIMES_MAX = 500;

// Liste vivante (créée à la volée sur un état ancien qui ne la porte pas).
function postsSupprimes() {
  if (typeof state === "undefined" || !state) return [];
  if (!Array.isArray(state.deletedPostIds)) state.deletedPostIds = [];
  return state.deletedPostIds;
}

function postSupprime(id) {
  if (!id) return false;
  return postsSupprimes().indexOf(id) > -1;
}

// Enregistre la suppression. Ré-inscrit en QUEUE un id déjà connu : la borne
// évacue les plus anciens, et une suppression qu'on vient de rejouer est la
// dernière chose qu'il faut oublier.
function marquerPostSupprime(id) {
  if (!id) return;
  // Une publication supprimée emporte ses photos gardées sur l'appareil (cache des photos publiques).
  try { passioMediaProteges.cachePhotos.oublierPublication(String(id)); } catch (_) {}
  var liste = postsSupprimes();
  var i = liste.indexOf(id);
  if (i > -1) liste.splice(i, 1);
  liste.push(id);
  if (liste.length > POSTS_SUPPRIMES_MAX) liste.splice(0, liste.length - POSTS_SUPPRIMES_MAX);
}

// UNION avec une liste venue d'ailleurs (blob serveur d'un autre appareil).
// ⚠️ Jamais un remplacement : `_applyUserState` recopie les clés du blob telles
// quelles, donc un blob écrit AVANT une suppression locale l'effacerait — et le
// post reviendrait au rafraîchissement suivant, ce que tout ce bloc existe pour
// empêcher.
function fusionnerPostsSupprimes(entrants) {
  if (!Array.isArray(entrants) || !entrants.length) return;
  var liste = postsSupprimes();
  entrants.forEach(function (id) {
    if (typeof id === "string" && id && liste.indexOf(id) === -1) liste.push(id);
  });
  if (liste.length > POSTS_SUPPRIMES_MAX) liste.splice(0, liste.length - POSTS_SUPPRIMES_MAX);
}

// Retire de TOUS les tableaux vivants les copies d'une publication supprimée.
// Appelée à la suppression, après une hydratation serveur et au démarrage : un
// seul oubli de tableau suffit à faire réapparaître le contenu (cause ①).
function purgerPostsSupprimes() {
  try {
    if (typeof state === "undefined" || !state) return 0;
    var liste = postsSupprimes();
    if (!liste.length) return 0;
    var morts = {};
    liste.forEach(function (id) { morts[id] = true; });
    var retires = 0;
    var filtre = function (arr) {
      if (!Array.isArray(arr)) return arr;
      var out = arr.filter(function (p) { return !(p && morts[p.id]); });
      retires += (arr.length - out.length);
      return out;
    };
    state.userPosts = filtre(state.userPosts);
    state.supabasePosts = filtre(state.supabasePosts);
    if (state.seed) state.seed.posts = filtre(state.seed.posts);
    window._feedExtraPosts = filtre(window._feedExtraPosts || []);
    return retires;
  } catch (e) { return 0; }
}

// « Cette publication est-elle la mienne ? » — donc : puis-je la supprimer ?
//
// ⚠️ Le test portait sur `p._source === "me"`, c'est-à-dire sur la PROVENANCE DE
// LA COPIE AFFICHÉE, pas sur l'auteur. Or `allFeedPosts` dédoublonne dans
// l'ordre seed → supabase → me : dès que la copie SERVEUR d'un post est
// chargée, c'est elle qui s'affiche, avec `_source === "supabase"` — et le
// bouton « ⋯ » de MA propre publication disparaissait de la carte. Rien ne le
// signalait ; il ne restait que la fiche ouverte (qui, elle, teste bien
// `userPosts`) pour supprimer. La question est l'AUTEUR, jamais la source.
// ⚠️ LE ⋯ D'UNE PUBLICATION D'AUTRUI OUVRE « SIGNALER / BLOQUER » (MOD-02, 2026-09-14).
// `reportPost` existait, avec son motif et son verdict lu, mais AUCUNE surface
// ne l'appelait : le ⋯ n'était rendu que sur ses propres publications. Un
// contenu illicite dans le fil n'avait donc pas de porte de signalement — ce
// que le règlement européen (DSA art. 16) exige d'un hébergeur. Le contenu de
// DÉMONSTRATION (auteur `u_…`) n'a pas de ⋯ : il n'existe pas en base.
function _boutonOptionsPost(p) {
  if (!p || !p.id) return "";
  var svg = '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="19" cy="12" r="1.7"/></svg>';
  if (_estMonPost(p)) {
    return '<button class="post-menu-btn" data-options-post="auteur" aria-label="Options de la publication" title="Options">' + svg + '</button>';
  }
  var auteur = String(p.authorId || "");
  if (!auteur || /^u_/.test(auteur)) return "";
  return '<button class="post-menu-btn" data-options-post="autrui" aria-label="Signaler ou bloquer" title="Signaler ou bloquer">' + svg + '</button>';
}

function _clicOptionsPost(e) {
  var post = this.closest(".post[data-postid]");
  if (!post || !post.dataset.postid) return;
  e.stopPropagation();
  if (this.dataset.optionsPost === "auteur") openPostOptions(post.dataset.postid);
  else if (this.dataset.optionsPost === "autrui") openPostOptionsAutrui(post.dataset.postid);
}

function _lierOptionsPost(racine) {
  racine.querySelectorAll(".post[data-postid] > .post-header > button.post-menu-btn[data-options-post]").forEach(function (b) {
    b.addEventListener("click", _clicOptionsPost);
  });
}

function _estMonPost(p) {
  if (!p || !p.id) return false;
  if ((state.userPosts || []).some(function (up) { return up && up.id === p.id; })) return true;
  var moi = (typeof MY_UID !== "undefined" && MY_UID) ? MY_UID : null;
  // Le contenu de démonstration n'appartient à personne : il n'a pas d'options.
  if (p._source === "seed") return false;
  return !!(moi && p.authorId && p.authorId === moi);
}

