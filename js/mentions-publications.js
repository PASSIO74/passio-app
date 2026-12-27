// ══════════════════════════════════════════════════════════════════════════
// PASSIO — MENTIONS @ DANS LES PUBLICATIONS (2026-12-12)
// ──────────────────────────────────────────────────────────────────────────
// Demande de Benjamin (capture du Studio, « @lea » tapé dans « Ton message ») :
// « Il faut pouvoir marquer les utilisateurs avec le @ dans les posts ».
//
// Trois gestes, la MÊME convention que les commentaires (app-04, ASTRA-24) :
//   ① ÉCRIRE — dans « Ton message » (`#postText`) et dans « Modifier le texte »
//      (`#pubTexteEdit`), taper « @ » propose des comptes : ceux qu'on connaît
//      déjà, puis la recherche de personnes (`supaSearchUsers`, app-08) dès
//      3 lettres. Choisir insère « @Nom du compte ».
//   ② LIRE — dans le texte d'une publication (carte du fil, page de la
//      publication, carte citée), « @Nom » d'un compte RÉEL devient un lien
//      vers son profil. Un nom que l'appareil ne connaît pas encore est
//      demandé à la base (une requête groupée), puis le texte est repeint.
//   ③ PRÉVENIR — une fois la publication EN BASE (`_pubDone`, app-08), ou une
//      correction de texte enregistrée (`enregistrerTextePublication`, app-04),
//      les IDENTIFIANTS des comptes mentionnés partent à `notifier_mentions`
//      (genre 'publication', migration du 2026-12-12) : le SERVEUR vérifie la
//      publication, autorise chaque destinataire et écrit la notification.
//
// ⚠️ LE NOM, PAS L'IDENTIFIANT @handle. 21 comptes sur 23 portent encore
// l'identifiant attribué d'office (« membre.<18 caractères> », migration du
// 2026-12-09) : l'insérer écrirait « @membre.9c1f0e2b… » dans le texte. Le nom
// du compte est ce que les commentaires écrivent déjà, ce que le serveur sait
// vérifier (`position('@' || lower(username) in lower(content))`) et ce qu'un
// lecteur comprend.
//
// ⚠️ UN NOM N'EST PAS UNE IDENTITÉ. Deux comptes peuvent porter le même nom :
// le choix fait dans la liste tranche (`choixRecents`) ; sans choix, tous les
// homonymes sont prévenus — la règle des commentaires (mention-serveur ①).
//
// ⚠️ SEULS LES COMPTES RÉELS (identifiant uuid) sont proposés, liés et
// prévenus. Les personnages de démonstration (`u_…`, `buildSeed`) n'ont ni
// profil en base ni notification : une publication réelle ne les cite pas, et
// les exemples ne portent aucune mention.
//
// Chargé AVANT le bloc app (comme first-run.js) : `boot()` peint le fil dès sa
// première microtâche. Rien ici ne lit l'app au chargement — seulement à l'appel.
//
// Coupures, prioritaires sur tout :
//   window.PASSIO_MENTIONS_PUBLICATIONS === false
//   localStorage.passio_mentions_publications === "0"
// Coupé : le texte redevient du texte, la boîte ne s'ouvre plus, rien ne part.
// ══════════════════════════════════════════════════════════════════════════
(function () {
  "use strict";

  var CHAMPS = "#postText, #pubTexteEdit";
  var NOM_MAX = 40;            // NOM_COMPTE_MAX (app-02) : un nom de compte fait au plus 40 caractères
  var MOTS_MAX = 5;            // un nom à demander à la base : 1 à 5 mots après « @ »
  var MENTIONS_MAX = 20;       // plafond de `notifier_mentions`
  var SUGGESTIONS_MAX = 6;
  var RECHERCHE_MIN = 3;       // RECHERCHE_PERSONNES_MIN (app-08)
  var INCONNU_DUREE_MS = 10 * 60 * 1000;  // un nom que la base a tranché n'est pas redemandé avant
  var PANNE_DUREE_MS = 60 * 1000;         // un nom resté sans réponse (panne) se redemande après
  var NOMS_TEXTE_MAX = 48;                // noms demandés avant de prévenir (deux lots de 24)
  var UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  var HANDLE_D_OFFICE_RE = /^membre\.[0-9a-z]{6,}$/;

  function actif() {
    try { if (window.PASSIO_MENTIONS_PUBLICATIONS === false) return false; } catch (e) {}
    try { if (localStorage.getItem("passio_mentions_publications") === "0") return false; } catch (e) {}
    return true;
  }

  // Jamais muet : une étape en panne se lit dans le journal de diagnostic.
  function fail(etape, e) {
    try { if (typeof diagLog === "function") diagLog("mentions_publications " + etape, e && e.message); } catch (x) {}
  }

  function echapper(s) {
    if (typeof escapeHtml === "function") return escapeHtml(s);
    return String(s).replace(/[&<>"']/g, function (m) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[m];
    });
  }

  function plier(v) {
    if (typeof plierRecherche === "function") return plierRecherche(v);
    return String(v == null ? "" : v).toLowerCase();
  }

  // Un caractère qui prolonge un mot (lettre de n'importe quelle écriture qui a
  // une casse, chiffre, tiret bas). Sans regex Unicode : les vieux WebKit.
  function motCar(c) {
    if (!c) return false;
    return /[0-9_]/.test(c) || c.toLowerCase() !== c.toUpperCase();
  }

  function moiId() {
    try { return (typeof MY_UID !== "undefined" && MY_UID) ? String(MY_UID) : null; } catch (e) { return null; }
  }
  function estCompteReel(id) { return UUID_RE.test(String(id || "")); }
  function estBloque(id) {
    try { return typeof isBlocked === "function" && isBlocked(id); } catch (e) { return false; }
  }

  // ── LES COMPTES CONNUS DE CET APPAREIL ────────────────────────────────────
  // `state.seed.users` reçoit chaque profil réel croisé (`cacheRemoteProfile`) ;
  // le compte courant n'y est pas (« moi » = `state.user.general`).
  // Les comptes que la BASE a résolus sont gardés ici aussi : `cacheRemoteProfile`
  // ignore le compte courant, et `state.seed.users` ne survit pas à un
  // rechargement (`_leanState`) — une publication rejouée depuis la file hors
  // ligne doit retrouver les mêmes noms.
  var resolus = new Map();       // id → compte
  var cacheComptes = null;
  function comptesReels() {
    var us = [];
    try { us = (typeof state !== "undefined" && state && state.seed && state.seed.users) || []; } catch (e) { us = []; }
    var sig = us.length + ":" + resolus.size + ":" + (moiId() || "");
    if (cacheComptes && cacheComptes.sig === sig && cacheComptes.t > Date.now() - 3000) return cacheComptes.liste;
    var vus = {}, liste = [];
    function ajouter(u) {
      if (!u || !u.id || !estCompteReel(u.id)) return;
      var nom = String(u.name || "").trim();
      if (!nom || nom.length > NOM_MAX) return;
      var cle = u.id + "|" + nom.toLowerCase();
      if (vus[cle]) return;
      vus[cle] = 1;
      liste.push({ id: String(u.id), name: nom, handle: u.handle || "", avatar: u.avatar, profileEmoji: u.profileEmoji, photoUrl: u.photoUrl || null });
    }
    us.forEach(ajouter);
    resolus.forEach(ajouter);
    try {
      var g = (state.user && state.user.general) || {};
      var mid = moiId();
      if (mid && g.username) ajouter({ id: mid, name: g.username, handle: g.handle, avatar: g.color, profileEmoji: g.emoji, photoUrl: g.avatarPhoto || null });
    } catch (e) {}
    // Le plus long d'abord : « @Nina Costa » avant « @Nina ».
    liste.sort(function (a, b) { return b.name.length - a.name.length; });
    liste.noms = new Set(liste.map(function (u) { return u.name.toLowerCase(); }));
    cacheComptes = { sig: sig, t: Date.now(), liste: liste };
    return liste;
  }

  // Le dernier choix fait dans la liste pour un nom (homonymes).
  var choixRecents = new Map();
  function retenirChoix(nom, id) {
    choixRecents.delete(nom.toLowerCase());
    choixRecents.set(nom.toLowerCase(), String(id));
    if (choixRecents.size > 50) choixRecents.delete(choixRecents.keys().next().value);
  }

  // ── LIRE UN TEXTE ─────────────────────────────────────────────────────────
  // Rend { mentions: [{ debut, fin, nom, id, ids }], inconnus: [noms à demander] }.
  // Une mention commence par « @ » en début de mot (« bob@mail.fr » n'en est
  // pas une) et nomme un compte connu ; le plus long nom gagne ; le nom doit
  // être suivi d'une fin de mot. Comparaison sans casse mais AVEC les accents :
  // c'est ce que le serveur vérifie (`lower()`, pas de pliage), donc un lien
  // affiché est une notification acceptée.
  // ⚠️ Un nom COURT connu n'avale pas un nom plus long inconnu (relecture du
  // 2026-12-12) : « @Marc Dupont » avec seul « Marc » en mémoire liait Marc et le
  // prévenait. Les noms plus longs possibles sont rendus dans `inconnus`, à
  // demander à la base ; le plus long qui existe gagne ensuite.
  function analyser(texte) {
    var t = String(texte == null ? "" : texte);
    var res = { mentions: [], inconnus: [] };
    if (t.indexOf("@") < 0) return res;
    var comptes = comptesReels();
    for (var i = 0; i < t.length; i++) {
      if (t[i] !== "@") continue;
      var avant = i > 0 ? t[i - 1] : "";
      if (avant && (motCar(avant) || avant === "@")) continue;
      var trouve = null;
      for (var k = 0; k < comptes.length; k++) {
        // Morceau par morceau : une minuscule peut changer la LONGUEUR d'un
        // texte entier (« İ »), et décaler toutes les positions qui suivent.
        var n = comptes[k].name, nb = n.toLowerCase();
        if (t.substr(i + 1, n.length).toLowerCase() !== nb) continue;
        var apres = t[i + 1 + n.length];
        if (apres && motCar(apres) && motCar(n[n.length - 1])) continue;
        if (trouve && trouve.nb !== nb) break;            // liste triée : seuls les homonymes suivent
        if (!trouve) trouve = { nb: nb, longueur: n.length, ids: [] };
        if (trouve.ids.indexOf(comptes[k].id) < 0) trouve.ids.push(comptes[k].id);
      }
      var plusLongQue = trouve ? trouve.longueur : 0;
      candidats(t, i + 1).forEach(function (c) {
        if (c.length > plusLongQue && !comptes.noms.has(c) && res.inconnus.indexOf(c) < 0) res.inconnus.push(c);
      });
      if (trouve) {
        var choisi = choixRecents.get(trouve.nb);
        var ids = (choisi && trouve.ids.indexOf(choisi) > -1) ? [choisi] : trouve.ids;
        res.mentions.push({ debut: i, fin: i + 1 + trouve.longueur, nom: t.substr(i + 1, trouve.longueur), id: ids[0], ids: ids });
        i += trouve.longueur;
      }
    }
    return res;
  }

  // Les noms possibles après un « @ » inconnu : 1 à MOTS_MAX mots séparés par
  // une espace, chacun aussi sans sa ponctuation finale (« @Léa, viens »).
  function candidats(t, depart) {
    var out = [];
    var suite = t.slice(depart, depart + NOM_MAX + 1);
    var m = /^[^\s@]+(?: [^\s@]+){0,4}/.exec(suite);
    if (!m) return out;
    var mots = m[0].split(" ").slice(0, MOTS_MAX);
    var acc = "";
    for (var j = 0; j < mots.length; j++) {
      acc = j ? acc + " " + mots[j] : mots[j];
      if (acc.length > NOM_MAX) break;
      [acc, acc.replace(/[.,;:!?…)»"'’]+$/, "")].forEach(function (c) {
        c = c.toLowerCase();
        if (c && out.indexOf(c) < 0) out.push(c);
      });
    }
    return out;
  }

  // ── PEINDRE UN TEXTE ──────────────────────────────────────────────────────
  // Tout le texte passe par `escapeHtml` ; une mention est un <span> sans aucune
  // donnée dans son gestionnaire (l'identifiant est lu dans `data-mention`).
  // `options.demo` : une publication d'EXEMPLE — pas de mention.
  // `options.longueur` : ne peindre que le DÉBUT (carte tronquée). L'analyse se
  // fait sur le texte ENTIER : la carte lie exactement ce que la page liera.
  function corpsHTML(texte, options) {
    var t = String(texte == null ? "" : texte);
    var lim = (options && typeof options.longueur === "number") ? Math.max(0, Math.min(options.longueur, t.length)) : t.length;
    if (typeof escapeHtml !== "function" || !actif() || (options && options.demo) || t.indexOf("@") < 0) return echapper(t.slice(0, lim));
    var a;
    try { a = analyser(t); } catch (e) { fail("analyser", e); return escapeHtml(t.slice(0, lim)); }
    var out = "", pos = 0;
    a.mentions.forEach(function (m) {
      if (m.fin > lim) return;
      out += escapeHtml(t.slice(pos, m.debut))
        + '<span class="post-mention" role="button" tabindex="0" data-mention="' + escapeHtml(m.id) + '"'
        + '>' + escapeHtml(t.slice(m.debut, m.fin)) + '</span>';
      pos = m.fin;
    });
    out += escapeHtml(t.slice(pos, lim));
    if (a.inconnus.length) demander(a.inconnus);
    return out;
  }

  // Où couper un texte long (« Lire la suite ») sans couper une mention en deux.
  function coupure(texte, n) {
    var t = String(texte == null ? "" : texte);
    if (!actif() || t.length <= n || t.indexOf("@") < 0) return n;
    try {
      var ms = analyser(t).mentions;
      for (var i = 0; i < ms.length; i++) {
        if (ms[i].debut < n && ms[i].fin > n) return ms[i].debut > 0 ? ms[i].debut : ms[i].fin;
      }
    } catch (e) { fail("coupure", e); }
    return n;
  }

  // ── DEMANDER À LA BASE LES NOMS INCONNUS ──────────────────────────────────
  // Une requête groupée (24 noms au plus), égalité sans casse : `ilike` sans
  // joker de notre fait, et un tri qui ne garde que l'égalité exacte (un `_` ou
  // un `%` dans un nom resterait un joker). Chaque nom est DATÉ À LA RÉPONSE de
  // la base, trouvé ou non : il n'est pas redemandé avant 10 minutes (une
  // minute s'il est resté sans réponse) — sans quoi un nom trouvé mais absent
  // des noms connus se redemandait à chaque repeinte. Pendant la requête, il
  // porte sa PROMESSE : qui en a besoin l'ATTEND au lieu de conclure sur
  // l'ancien cache (seconde relecture du 2026-12-12 : la carte, peinte avant
  // l'insert, lançait la résolution, la notification partait pendant qu'elle
  // volait, et « @Marc Dupont » prévenait Marc). Hors serveur : rien.
  var demandes = new Map();      // nom en minuscules → { t, ok, p } : instant, réponse reçue, requête en vol
  var aDemander = new Set();
  var enVol = false, minuteur = null;
  function serveurDispo() {
    return !!(window._supaReal && typeof supa !== "undefined" && supa && typeof supa.from === "function");
  }
  function aRedemander(n, maintenant) {
    var vu = demandes.get(n);
    if (!vu) return true;
    if (vu.p) return false;                        // en vol : sa réponse arrive
    return maintenant - vu.t >= (vu.ok ? INCONNU_DUREE_MS : PANNE_DUREE_MS);
  }
  function tranche(n) {                            // la base a répondu pour ce nom
    var vu = demandes.get(n);
    return !!(vu && vu.ok && !vu.p);
  }
  function demander(noms) {
    var maintenant = Date.now();
    noms.forEach(function (n) { if (aRedemander(n, maintenant)) aDemander.add(n); });
    if (aDemander.size && !minuteur && !enVol) minuteur = setTimeout(resoudre, 250);
  }
  // Rend vrai si un compte NOUVEAU est connu (un nom de plus à lier).
  function interroger(lot) {
    var filtre = lot.map(function (n) { return 'username.ilike."' + n.replace(/["\\]/g, "") + '"'; }).join(",");
    var promesse = null;
    // Un nom n'est daté que par SA requête : une requête plus récente pour le
    // même nom garde la main.
    var conclure = function (ok) {
      var t = Date.now();
      lot.forEach(function (n) {
        var vu = demandes.get(n);
        if (vu && vu.p === promesse) { demandes.delete(n); demandes.set(n, { t: t, ok: ok }); }
      });
    };
    var panne = function (e) { fail("resoudre", e); conclure(false); return false; };
    promesse = Promise.resolve().then(function () {
      return supa.from("profiles").select("id, username, handle, emoji, color, avatar_url").or(filtre).limit(60);
    }).then(function (r) {
      if (!r || r.error) return panne(r && r.error);
      var nouveau = false;
      (r.data || []).forEach(function (row) {
        var nom = String((row && row.username) || "").trim();
        if (!row || !estCompteReel(row.id) || !nom || nom.length > NOM_MAX || lot.indexOf(nom.toLowerCase()) < 0) return;
        try { if (typeof cacheRemoteProfile === "function") cacheRemoteProfile(row); } catch (e) { fail("cache", e); }
        var ancien = resolus.get(row.id);
        if (!ancien || ancien.name !== nom) {
          resolus.set(row.id, { id: String(row.id), name: nom, handle: row.handle || "", avatar: row.color, profileEmoji: row.emoji, photoUrl: row.avatar_url || null });
          nouveau = true;
        }
      });
      if (nouveau) cacheComptes = null;
      conclure(true);
      return nouveau;
    }).catch(panne);
    var debut = Date.now();
    lot.forEach(function (n) { demandes.delete(n); demandes.set(n, { t: debut, ok: false, p: promesse }); });
    while (demandes.size > 1000) demandes.delete(demandes.keys().next().value);
    return promesse;
  }
  function resoudre() {
    minuteur = null;
    if (enVol || !aDemander.size) return Promise.resolve(false);
    if (!serveurDispo()) { aDemander.clear(); return Promise.resolve(false); }
    var maintenant = Date.now(), lot = [];
    Array.from(aDemander).forEach(function (n) {
      if (lot.length >= 24) return;
      aDemander.delete(n);
      if (aRedemander(n, maintenant)) lot.push(n);     // déjà en vol ou tranché entre-temps : rien
    });
    if (!lot.length) return Promise.resolve(false);
    enVol = true;
    return interroger(lot).then(function (nouveau) {
      if (nouveau) repeindre();
      return nouveau;
    }).then(function (v) {
      enVol = false;
      if (aDemander.size && !minuteur) minuteur = setTimeout(resoudre, 250);
      return v;
    });
  }
  // Avant de PRÉVENIR : tous les noms possibles du texte que l'appareil ne
  // connaît pas sont demandés à la base et la réponse est ATTENDUE — celle
  // d'une requête déjà en vol comprise. Un nom resté sans réponse est redemandé
  // une fois. Rend les noms qui restent DOUTEUX (la base n'a pas répondu, ou
  // plus de 48 noms) : une mention qu'un de ces noms pourrait prolonger ne
  // prévient personne — une notification manquée plutôt qu'une notification
  // au mauvais compte.
  function resoudreTexte(texte) {
    var tous = analyser(texte).inconnus;
    if (!tous.length) return Promise.resolve([]);
    if (!serveurDispo()) return Promise.resolve(tous);
    var noms = tous.slice(0, NOMS_TEXTE_MAX), reste = tous.slice(NOMS_TEXTE_MAX), nouveau = false;
    function tour() {
      var attentes = [], lot = [], maintenant = Date.now();
      noms.forEach(function (n) {
        var vu = demandes.get(n);
        if (vu && vu.p) { if (attentes.indexOf(vu.p) < 0) attentes.push(vu.p); }
        else if (!vu || !vu.ok || maintenant - vu.t >= INCONNU_DUREE_MS) lot.push(n);
      });
      for (var i = 0; i < lot.length; i += 24) attentes.push(interroger(lot.slice(i, i + 24)));
      return Promise.all(attentes).then(function (r) { if (r.some(Boolean)) nouveau = true; });
    }
    function douteux() { return noms.filter(function (n) { return !tranche(n); }).concat(reste); }
    return tour().then(function () {
      if (douteux().length > reste.length) return tour();
    }).then(function () {
      if (nouveau) repeindre();
      return douteux();
    });
  }

  // Repeint SUR PLACE le texte des publications à l'écran, une fois des noms
  // résolus. Pas de `renderFeed()` : une vidéo en lecture ne redémarre pas.
  // La signature du fil (`_feedDomSig`) se calcule sur les données, pas sur le
  // HTML : le prochain rendu complet relit les noms résolus et rend la même chose.
  function repeindre() {
    try {
      document.querySelectorAll(".post[data-postid] > .post-body").forEach(function (corps) {
        if (String(corps.textContent || "").indexOf("@") < 0) return;
        var id = corps.parentNode.getAttribute("data-postid");
        var p = (id && typeof findPostAnywhere === "function") ? findPostAnywhere(id) : null;
        if (!p) return;
        var demo = p._source === "seed";
        var page = !!corps.closest("#postDetailContent");
        var texte = page ? String(p.text || "")
          : (typeof texteActivitePartagee === "function" ? texteActivitePartagee(p) : String(p.text || ""));
        // L'accroche a son propre nœud, au-dessus : elle n'entre jamais dans le corps.
        if (typeof lireAccroche === "function") texte = lireAccroche(texte).reste;
        var suite = corps.querySelector(".post-lire-suite");
        var html;
        if (suite) {
          html = corpsHTML(texte, { demo: demo, longueur: coupure(texte, typeof limiteApercuTexte === "function" ? limiteApercuTexte(p, texte) : 220) }) + "…";
        } else {
          html = corpsHTML(texte, { demo: demo });
        }
        var temoin = document.createElement("div");
        temoin.innerHTML = html;
        if (suite) { temoin.appendChild(document.createTextNode(" ")); temoin.appendChild(suite.cloneNode(true)); }
        if (temoin.innerHTML === corps.innerHTML) return;
        // Dans le fil, conserver le bouton en place : le clone perdrait son
        // écouteur de clic et le clavier perdrait le focus pendant la réponse.
        if (suite && suite === corps.lastChild && suite.hasAttribute("data-carte-clic")) {
          temoin.lastChild.remove();
          while (suite.previousSibling) suite.previousSibling.remove();
          suite.before(...temoin.childNodes);
        } else {
          corps.innerHTML = temoin.innerHTML;
        }
        lier(corps);
      });
      // Le lot UI-3B ré-enveloppe la ligne 📍 d'un souvenir (texte repeint sur place).
      if (window.PassioUIV3) { window.PassioUIV3.decorateFeed(); window.PassioUIV3.decorateOpenPost(); }
    } catch (e) { fail("repeindre", e); }
  }

  // Même écouteur après une insertion, un dépliage ou une résolution tardive.
  // Une mention ne doit agir que dans le texte d'une carte ou de sa citation.
  function clicMention(ev) {
    window.ouvrirMentionPublication(ev, this);
  }
  function lier(racine) {
    racine.querySelectorAll(".post-body > .post-mention[data-mention]").forEach(function (el) {
      el.addEventListener("click", clicMention);
    });
  }

  // ── OUVRIR LE PROFIL D'UNE MENTION ────────────────────────────────────────
  // Le toucher s'arrête ici : `.post-body` ouvrirait la publication.
  window.ouvrirMentionPublication = function (ev, el) {
    try { if (ev) { ev.stopPropagation(); ev.preventDefault(); } } catch (e) {}
    var id = el && el.getAttribute ? el.getAttribute("data-mention") : null;
    if (!id || !estCompteReel(id)) return false;
    try { if (window.tel && tel.action) tel.action("mention_ouverte", { soi: id === moiId() ? 1 : 0 }); } catch (e) {}
    try {
      if (typeof openUserProfile === "function") openUserProfile(id, id === moiId() ? "me" : "mention");
    } catch (e) { fail("ouvrir_profil", e); }
    return false;
  };

  // ── ÉCRIRE : LA BOÎTE DE SUGGESTIONS ──────────────────────────────────────
  var boite = null, champActif = null, longueurRequete = 0, requete = "";
  var proposes = [], rang = 0, seqRecherche = 0, minuteurRecherche = null;

  // Retire la boîte, garde le champ suivi (une réponse de la recherche peut encore la rouvrir).
  function retirerBoite() {
    if (boite && boite.parentNode) boite.parentNode.removeChild(boite);
    boite = null;
    proposes = [];
    if (champActif) { try { champActif.removeAttribute("aria-expanded"); } catch (e) {} }
  }
  function fermer() {
    if (minuteurRecherche) { clearTimeout(minuteurRecherche); minuteurRecherche = null; }
    seqRecherche++;
    retirerBoite();
    champActif = null;
  }

  function rangCompte(u, q) {
    if (!q) return 0;
    var nom = plier(u.name);
    if (nom.indexOf(q) === 0) return 0;
    if (u.handle && !HANDLE_D_OFFICE_RE.test(u.handle) && String(u.handle).indexOf(q) === 0) return 0;
    if (nom.split(/[^a-z0-9]+/).some(function (mot) { return mot && mot.indexOf(q) === 0; })) return 1;
    if (nom.indexOf(q) > -1) return 2;
    return -1;
  }

  // Les comptes proposés pour « @q » : réels, ni moi ni bloqués ; d'abord ceux
  // dont le nom commence par q, puis ceux que je suis, puis l'ordre alphabétique.
  function suggestions(q, enPlus) {
    var mid = moiId();
    var suivis = [];
    try { suivis = (state.user && state.user.following) || []; } catch (e) {}
    var vus = {}, out = [];
    comptesReels().concat(enPlus || []).forEach(function (u) {
      if (!u || !u.id || vus[u.id] || u.id === mid || estBloque(u.id)) return;
      var r = rangCompte(u, q);
      if (r < 0) return;
      if (!q && suivis.indexOf(u.id) < 0) return;    // « @ » seul : les comptes que je suis
      vus[u.id] = 1;
      out.push({ u: u, r: r, suivi: suivis.indexOf(u.id) > -1 ? 0 : 1 });
    });
    out.sort(function (a, b) {
      return (a.r - b.r) || (a.suivi - b.suivi) || a.u.name.localeCompare(b.u.name);
    });
    return out.slice(0, SUGGESTIONS_MAX).map(function (x) { return x.u; });
  }

  // « @q » juste avant le curseur ; q peut compter jusqu'à quatre mots (« @Marc D »
  // propose « Marc Dupont »). La recherche en base ne part que pour UN mot : les
  // comptes qu'elle a trouvés sont déjà connus quand on tape la suite.
  function detecter(el) {
    var val = String(el.value || "");
    var pos = (typeof el.selectionStart === "number") ? el.selectionStart : val.length;
    var m = /(^|[\s(\[«"“'])@([^\s@]{0,30}(?: [^\s@]{1,30}){0,3})$/.exec(val.slice(0, pos));
    if (!m) { if (champActif === el) fermer(); return; }
    requete = m[2];
    longueurRequete = m[2].length;
    var q = plier(m[2]);
    if (minuteurRecherche) { clearTimeout(minuteurRecherche); minuteurRecherche = null; }
    var liste = suggestions(q);
    // Le nom tapé est COMPLET (celui d'un compte proposé) : la mention est
    // faite, la boîte se ferme. Restée ouverte, elle couvrait le bouton sous le
    // champ — « Enregistrer » de « Modifier le texte » : l'appui choisissait la
    // suggestion et la correction ne partait jamais (Benjamin, 2026-12-12).
    if (q && liste.some(function (u) { return plier(u.name) === q; })) { ++seqRecherche; if (champActif === el) fermer(); return; }
    afficher(el, liste);
    if (q.indexOf(" ") < 0 && q.replace(/[^a-z0-9]/g, "").length >= RECHERCHE_MIN && typeof supaSearchUsers === "function") {
      var seq = ++seqRecherche;
      minuteurRecherche = setTimeout(function () {
        minuteurRecherche = null;
        Promise.resolve(supaSearchUsers(m[2])).then(function (res) {
          if (seq !== seqRecherche || champActif !== el || !Array.isArray(res)) return;
          var serveur = res.filter(function (r) { return r && estCompteReel(r.id); }).map(function (r) {
            return { id: r.id, name: String(r.username || "").trim(), handle: r.handle || "", avatar: r.color, profileEmoji: r.emoji, photoUrl: r.photoUrl || null };
          }).filter(function (u) { return u.name && u.name.length <= NOM_MAX; });
          afficher(el, suggestions(q, serveur));
        }).catch(function (e) { fail("recherche", e); });
      }, 220);
    }
  }

  function afficher(el, liste) {
    if (champActif && champActif !== el) retirerBoite();
    champActif = el;
    if (!liste.length) { retirerBoite(); return; }
    proposes = liste;
    rang = 0;
    // ⚠️ PAS l'identifiant `mention-box` des commentaires : leur écouteur de
    // clic (app-04) retire `#mention-box` — il aurait arraché celle-ci.
    if (!boite || !boite.isConnected) {
      boite = document.createElement("div");
      boite.id = "mentionBoxPublication";
      boite.className = "mention-box mention-box-publication";
      boite.setAttribute("role", "listbox");
      boite.setAttribute("aria-label", "Comptes à mentionner");
      document.body.appendChild(boite);
    }
    while (boite.firstChild) boite.removeChild(boite.firstChild);
    liste.forEach(function (u, i) {
      var ligne = document.createElement("div");
      ligne.className = "mention-row";
      ligne.setAttribute("role", "option");
      ligne.setAttribute("aria-selected", i === rang ? "true" : "false");
      ligne.setAttribute("data-mention-id", u.id);
      var av = document.createElement("div");
      av.className = "avatar sm";
      av.style.flexShrink = "0";
      try {
        var profil = { avatar: u.avatar || "#64748b", profileEmoji: u.profileEmoji || "👤", name: u.name, photoUrl: u.photoUrl || null };
        av.style.background = (typeof avatarBg === "function") ? avatarBg(profil) : "#64748b";
        av.innerHTML = (typeof avatarInner === "function") ? avatarInner(profil) : echapper(u.name[0] || "?");
      } catch (e) { fail("avatar", e); }
      var bloc = document.createElement("span");
      bloc.className = "mention-texte";
      var nom = document.createElement("span");
      nom.className = "mention-name";
      nom.textContent = u.name;
      bloc.appendChild(nom);
      if (u.handle && !HANDLE_D_OFFICE_RE.test(u.handle)) {
        var h = document.createElement("span");
        h.className = "mention-handle";
        h.textContent = "@" + u.handle;
        bloc.appendChild(h);
      }
      ligne.appendChild(av);
      ligne.appendChild(bloc);
      // `mousedown` + preventDefault : le champ garde le focus (et le clavier
      // du téléphone reste ouvert), comme la boîte des commentaires.
      ligne.addEventListener("mousedown", function (ev) { ev.preventDefault(); choisir(u); });
      boite.appendChild(ligne);
    });
    try { el.setAttribute("aria-expanded", "true"); } catch (e) {}
    placer();
  }

  // Sous le champ s'il y a la place dans la partie VISIBLE de l'écran (le
  // clavier du téléphone en mange le bas), sinon au-dessus.
  function placer() {
    if (!boite || !champActif) return;
    var r = champActif.getBoundingClientRect();
    var vv = window.visualViewport;
    var haut = vv ? vv.offsetTop : 0;
    var bas = vv ? vv.offsetTop + vv.height : window.innerHeight;
    var largeur = Math.min(320, window.innerWidth - 16);
    boite.style.width = largeur + "px";
    boite.style.left = Math.max(8, Math.min(r.left, window.innerWidth - largeur - 8)) + "px";
    var dessous = bas - r.bottom - 10, dessus = r.top - haut - 10;
    if (dessous >= 150 || dessous >= dessus) {
      boite.style.top = (r.bottom + 4) + "px";
      boite.style.bottom = "auto";
      boite.style.maxHeight = Math.max(96, Math.min(264, dessous)) + "px";
    } else {
      boite.style.top = "auto";
      boite.style.bottom = (window.innerHeight - r.top + 4) + "px";
      boite.style.maxHeight = Math.max(96, Math.min(264, dessus)) + "px";
    }
  }

  function surligner() {
    if (!boite) return;
    Array.prototype.forEach.call(boite.children, function (l, i) {
      l.setAttribute("aria-selected", i === rang ? "true" : "false");
      if (i === rang && l.scrollIntoView) { try { l.scrollIntoView({ block: "nearest" }); } catch (e) {} }
    });
  }

  function choisir(u) {
    var el = champActif;
    if (!el || !u) return;
    var val = String(el.value || "");
    var pos = (typeof el.selectionStart === "number") ? el.selectionStart : val.length;
    var debut = pos - longueurRequete - 1;
    if (debut < 0 || val[debut] !== "@") { fermer(); return; }
    var insere = "@" + u.name + " ";
    var nouveau = val.slice(0, debut) + insere + val.slice(pos);
    var max = el.maxLength > 0 ? el.maxLength : 0;
    if (max && nouveau.length > max) {
      if (typeof toast === "function") toast("Texte trop long pour ajouter cette mention");
      fermer();
      return;
    }
    el.value = nouveau;
    var curseur = debut + insere.length;
    try { el.setSelectionRange(curseur, curseur); } catch (e) {}
    try { el.focus(); } catch (e) {}
    retenirChoix(u.name, u.id);
    fermer();
    try { if (window.tel && tel.action) tel.action("mention_inseree", { n: requete.length }); } catch (e) {}
    // Les écouteurs du champ (brouillon du Studio, hauteur) voient la saisie.
    try { el.dispatchEvent(new Event("input", { bubbles: true })); } catch (e) {}
  }

  document.addEventListener("input", function (e) {
    var el = e.target;
    if (!el || !el.matches || !el.matches(CHAMPS)) return;
    if (!actif()) { if (boite) fermer(); return; }
    try { detecter(el); } catch (x) { fail("detecter", x); fermer(); }
  });
  document.addEventListener("keydown", function (e) {
    if (!boite || !champActif || e.target !== champActif || !proposes.length) return;
    // Une composition (clavier prédictif, IME) garde Entrée et Tab : c'est elle
    // qui les valide, pas la boîte (même garde que la messagerie, app-04).
    if (e.isComposing || e.keyCode === 229) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      rang = (rang + (e.key === "ArrowDown" ? 1 : proposes.length - 1)) % proposes.length;
      surligner();
    } else if (e.key === "Enter" || e.key === "Tab") {
      e.preventDefault();
      choisir(proposes[rang]);
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      fermer();
    }
  }, true);
  document.addEventListener("click", function (e) {
    if (!boite) return;
    if (e.target === champActif) { try { detecter(champActif); } catch (x) { fermer(); } return; } // le curseur a pu quitter « @… »
    if (!boite.contains(e.target)) fermer();
  });
  document.addEventListener("focusout", function (e) {
    if (champActif && e.target === champActif) setTimeout(function () {
      if (champActif && document.activeElement !== champActif) fermer();
    }, 150);
  });
  try { if (window.visualViewport) window.visualViewport.addEventListener("resize", placer); } catch (e) {}
  window.addEventListener("resize", placer);

  // ── PRÉVENIR LES COMPTES MENTIONNÉS ───────────────────────────────────────
  // Les identifiants des comptes RÉELS qu'un texte mentionne (ni moi, ni un
  // personnage de démonstration), 20 au plus. `douteux` : les noms que la base
  // n'a pas tranchés — une mention qu'un nom PLUS LONG douteux pourrait
  // prolonger ne désigne personne avec certitude, elle est laissée de côté.
  function idsMentionnes(texte, douteux) {
    var mid = moiId(), ids = [], t = String(texte == null ? "" : texte);
    analyser(t).mentions.forEach(function (m) {
      if (douteux && douteux.length) {
        var longueur = m.fin - m.debut - 1;
        if (candidats(t, m.debut + 1).some(function (c) { return c.length > longueur && douteux.indexOf(c) > -1; })) return;
      }
      m.ids.forEach(function (id) { if (id !== mid && estCompteReel(id) && ids.indexOf(id) < 0) ids.push(id); });
    });
    return ids.slice(0, MENTIONS_MAX);
  }
  function signalerDoute(douteux) {
    if (douteux && douteux.length) fail("douteux", { message: douteux.length + " nom(s) sans réponse de la base" });
  }

  var notifiees = new Set();     // publications déjà annoncées par cet appareil
  function envoyer(postId, ids) {
    if (!ids.length || typeof _mentionnerServeur !== "function") return Promise.resolve(false);
    return Promise.resolve(_mentionnerServeur("publication", postId, ids)).catch(function (e) { fail("serveur", e); return false; });
  }

  // Appelée par `_pubDone` (app-08) quand la base a CONFIRMÉ la publication —
  // le serveur exige une publication de l'appelant qui existe et le nomme.
  function apresPublication(post) {
    try {
      if (!actif() || !post || !post.id || notifiees.has(post.id)) return Promise.resolve(false);
      if (!window._supaReal) return Promise.resolve(false);
      var texte = String(post.text || post.caption || "");
      if (texte.indexOf("@") < 0) return Promise.resolve(false);
      notifiees.add(post.id);
      return resoudreTexte(texte).catch(function (e) { fail("resoudre_texte", e); return analyser(texte).inconnus; }).then(function (douteux) {
        signalerDoute(douteux);
        var ids = idsMentionnes(texte, douteux);
        return ids.length ? envoyer(post.id, ids) : false;
      });
    } catch (e) { fail("apres_publication", e); return Promise.resolve(false); }
  }

  // Appelée par `enregistrerTextePublication` (app-04) après une correction
  // CONFIRMÉE par la base : seuls les comptes NOUVELLEMENT mentionnés.
  function apresModification(postId, ancien, nouveau) {
    try {
      if (!actif() || !postId || !window._supaReal) return Promise.resolve(false);
      if (String(nouveau || "").indexOf("@") < 0) return Promise.resolve(false);
      var deux = String(ancien || "") + "\n" + String(nouveau || "");
      return resoudreTexte(deux).catch(function (e) { fail("resoudre_texte", e); return analyser(deux).inconnus; }).then(function (douteux) {
        signalerDoute(douteux);
        var avant = idsMentionnes(ancien);        // large : tout ce qui était peut-être déjà nommé
        var ids = idsMentionnes(nouveau, douteux).filter(function (id) { return avant.indexOf(id) < 0; });
        return ids.length ? envoyer(postId, ids) : false;
      });
    } catch (e) { fail("apres_modification", e); return Promise.resolve(false); }
  }

  // ── OUVRIR UNE NOTIFICATION DE MENTION ────────────────────────────────────
  // Une mention vise une CONVERSATION (groupe) ou une PUBLICATION. Une
  // publication que cet appareil n'a pas encore lue (le fil n'en charge qu'une
  // page) est cherchée en base avant d'être ouverte — sans quoi la notification
  // disait « Publication introuvable ici ». Rend true si elle a pris la main.
  function ouvrirNotification(n) {
    try {
      var ref = n && n.refId;
      if (!actif() || !ref) return false;
      var convs = (typeof getConversations === "function") ? (getConversations() || []) : [];
      if (convs.some(function (c) { return c && c.id === ref; })) {
        try { closeModal(); } catch (e) {}
        if (typeof openConversation === "function") openConversation(ref);
        return true;
      }
      if (typeof postSupprime === "function" && postSupprime(ref)) return false;   // chemin historique : « n'existe plus »
      if (typeof findPostAnywhere === "function" && findPostAnywhere(ref)) return false; // chemin historique : `openPost`
      if (!window._supaReal || typeof _lienPartageChercherPost !== "function") return false;
      Promise.resolve(_lienPartageChercherPost(ref)).then(function () {
        if (findPostAnywhere(ref)) {
          try { closeModal(); } catch (e) {}
          openPost(ref);
        } else if (typeof toast === "function") {
          toast("Publication introuvable — elle a peut-être été supprimée, ou n'est pas visible pour toi");
        }
      }).catch(function (e) { fail("ouvrir_notification", e); });
      return true;
    } catch (e) { fail("ouvrir_notification", e); return false; }
  }

  window.PassioMentions = {
    repeindre: repeindre,
    version: 1,
    actif: actif,
    analyser: analyser,
    corpsHTML: corpsHTML,
    lier: lier,
    coupure: coupure,
    idsMentionnes: idsMentionnes,
    apresPublication: apresPublication,
    apresModification: apresModification,
    ouvrirNotification: ouvrirNotification,
    // Pour les bancs : forcer la résolution en attente, lire l'état.
    _resoudre: resoudre,
    _etat: function () { return { aDemander: Array.from(aDemander), demandes: Array.from(demandes.keys()), enVol: Array.from(demandes.keys()).filter(function (n) { return !!demandes.get(n).p; }), resolus: Array.from(resolus.keys()), notifiees: Array.from(notifiees), boite: !!boite }; },
  };
})();
