// ══════════════════════════════════════════════════════════════════════════
// RÉFÉRENTIEL PLAT DES PASSIONS — moteur de recherche (lot flat_passions_v1)
//
// « Recherche et choisis directement ce qui te passionne. »
//
// IL N'Y A QU'UN SEUL NIVEAU. « Enduro », « Guitare électrique »,
// « Astrophotographie » et « Sport » sont quatre passions au même rang. Aucune
// n'est « sous » une autre, aucune n'exige d'en ouvrir une avant. Le champ
// `broader` existe dans les données, il ne sort JAMAIS à l'écran : il sert à
// mieux classer (taper « moto enduro » doit trouver « Enduro ») et à suggérer.
//
// ── CE QUE CE FICHIER N'EST PAS ────────────────────────────────────────────
// Il ne contient PAS le référentiel. Les 1 900 entrées vivent dans
// `data/passions-v1.json`, téléchargé au PREMIER usage réel de la recherche.
// ⚠️ C'est structurel, pas une optimisation : `scripts/build.js` inline TOUT
// `<script src="js/…">` dans le monolithe de production. Un référentiel en JS
// finirait donc sur le chemin critique du démarrage, pour une donnée dont la
// grande majorité des sessions n'a jamais besoin.
//
// ── ACTIVATION — ACTIF PAR DÉFAUT depuis le 2026-09-01 ────────────────────
//   Le drapeau ne sait plus qu'ENLEVER. Coupures, prioritaires sur tout :
//     localStorage.flat_passions_v1 = "0"
//     window.PASSIO_FLAT_PASSIONS = false
//   Les anciens liens `?passio_preview=flat-passions-v1` restent tolérés, mais
//   ne décident plus rien.
//
// Aucune activation positive n'est écrite dans `localStorage`. Coupé, le lot
// rend l'application d'avant à l'octet près — c'est ce qui rend le retour
// arrière gratuit, sans redéploiement.
//
// ── QUATRE PIÈGES DE CE DÉPÔT, ÉVITÉS ICI EXPRESSÉMENT ────────────────────
// ① `state` vaut **null**, pas `undefined`, jusqu'à `state = loadState()`.
//    `typeof state === "undefined"` ne protège donc PAS `state.user` : c'est
//    ce motif exact qui a tué la reprise d'`ui-v4b-fiche.js` le 2026-08-28.
// ② Un module chargé hors bloc app doit écouter `passio:app-ready` ET y
//    remettre ses compteurs de reprise à zéro : en production le bloc app
//    n'est injecté qu'APRÈS le code d'accès, et un budget de reprise se
//    consomme entièrement pendant la saisie.
// ③ Jamais de `requestAnimationFrame` pour cadencer quoi que ce soit : il ne
//    part pas sur une page qui ne compose pas de frames (onglet caché,
//    headless, machine saturée).
// ④ Jamais de `catch` muet sur un chemin de rendu — `diagLog`, toujours.
//
// ── VIE PRIVÉE ────────────────────────────────────────────────────────────
// ⚠️ AUCUNE RECHERCHE LIBRE NE PART EN TÉLÉMÉTRIE. La frappe ne quitte
// l'appareil que vers `rechercher_passions` (RPC Supabase, corps de requête —
// que `js/telemetry.js` ne lit pas, il ne relève que l'URL sans query), et
// aucun événement de télémétrie ne transporte le texte tapé. Les surfaces qui
// affichent la frappe doivent porter un `data-tel` explicite : sans lui, la
// délégation de clic de `telemetry.js` retombe sur `textContent.slice(0, 40)`
// et emporterait le texte de la personne.
// ══════════════════════════════════════════════════════════════════════════
(function () {
  "use strict";

  var STORAGE_KEY = "flat_passions_v1";
  var URL_DATA = "data/passions-v1.json";
  var CLE_RECENTES = "passio_passions_recentes";
  var MAX_RECENTES = 12;

  function journal(quoi, e) {
    try {
      if (typeof diagLog === "function") diagLog("passions_flat " + quoi + " " + (e && e.message ? e.message : e || ""));
    } catch (_) {}
  }

  // ══════════════════════════════════════════════════════════════════════════
  // DRAPEAU
  // ══════════════════════════════════════════════════════════════════════════
  // ⚠️ ACTIF PAR DÉFAUT DEPUIS LE 2026-09-01, ET LE DRAPEAU NE SAIT PLUS
  // QU'ENLEVER. Même patron que les lots UI-3A et UI-4 : aucune valeur positive
  // n'active, rien n'est écrit dans `localStorage`, et les anciens liens
  // `?passio_preview=flat-passions-v1` restent tolérés sans plus rien décider.
  //
  // ⚠️ CE BASCULEMENT SUPPOSE LA MIGRATION APPLIQUÉE, et elle l'est : vérifié en
  // production le 2026-09-01 — 1 908 passions actives, 3 830 relations, les 19
  // identifiants historiques conservés, ZÉRO publication orpheline. L'ordre
  // n'était pas négociable : allumer avant la migration aurait ouvert une
  // recherche promettant 1 889 passions que la clé étrangère de
  // `posts.passion_id` aurait refusées à la publication.
  //
  // ⚠️ LA COUPURE RESTE ENTIÈRE, et c'est elle qui rend le retour arrière
  // gratuit : `localStorage.flat_passions_v1 = "0"` ou
  // `window.PASSIO_FLAT_PASSIONS = false` rendent le catalogue historique à
  // l'octet près, sans redéploiement.
  function coupeLocalement() {
    try { return localStorage.getItem(STORAGE_KEY) === "0"; } catch (e) { return false; }
  }

  function actif() {
    try { if (window.PASSIO_FLAT_PASSIONS === false) return false; } catch (e) {}
    if (coupeLocalement()) return false;
    return true;
  }

  // ══════════════════════════════════════════════════════════════════════════
  // NORMALISATION
  // ⚠️ CE PLIAGE DOIT RESTER IDENTIQUE à `norme()` de
  // `scripts/referentiel-passions.js` et à `normalized_label` en base. Trois
  // pliages différents, c'est « moto cross » qui trouve « Motocross » d'un
  // côté et pas de l'autre — et un défaut qu'aucun test unitaire local ne voit.
  // `tests/e2e/passions-plates.spec.js` compare le pliage du navigateur à celui
  // du référentiel construit.
  // ══════════════════════════════════════════════════════════════════════════
  function norme(s) {
    var t = String(s == null ? "" : s).toLowerCase();
    try { t = t.normalize("NFD").replace(/[\u0300-\u036f]/g, ""); } catch (e) {}
    return t.replace(/[^a-z0-9]+/g, " ").trim();
  }

  // Repli singulier : « guitares » doit rejoindre « guitare ». Volontairement
  // minimal — un désuffixage agressif fusionne des mots distincts (« bus » →
  // « bu »). Un seul `s`/`x` final, et seulement à partir de 4 lettres.
  function singulier(mot) {
    return (mot.length >= 4 && /[sx]$/.test(mot)) ? mot.slice(0, -1) : mot;
  }
  function mots(q) {
    return norme(q).split(" ").filter(Boolean);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // CHARGEMENT — une fois, à la demande, jamais au démarrage
  // ══════════════════════════════════════════════════════════════════════════
  var DONNEES = null;        // { parId, liste, index }
  var promesse = null;
  var echecChargement = false;

  function racineData() {
    // En développement les fichiers sont servis depuis la racine du dépôt ;
    // en production `dist/` porte la même arborescence (cf. scripts/build.js).
    // Un chemin RELATIF suit les deux sans configuration.
    return URL_DATA;
  }

  function construireIndex(paquet) {
    var liste = [];
    var parId = Object.create(null);
    (paquet.passions || []).forEach(function (l) {
      var p = {
        id: l[0], label: l[1], emoji: l[2], color: l[3],
        aliases: l[4] || [], broader: l[5] || null,
        popularity: l[6] || 0, is_broad: !!l[7],
      };
      p.nLabel = norme(p.label);
      p.nAliases = p.aliases.map(norme);
      // Formes repliées au singulier : « guitares » doit atteindre « Guitare »
      // par la MÊME règle de score, et pas seulement par la branche
      // approximative — sinon le départage se fait à la popularité et
      // « Guitare électrique » passe devant « Guitare ». Mesuré.
      p.sLabel = p.nLabel.split(" ").map(singulier).join(" ");
      p.sAliases = p.nAliases.map(function (a) { return a.split(" ").map(singulier).join(" "); });
      parId[p.id] = p;
      liste.push(p);
    });

    // La botte de foin d'une entrée inclut le libellé de son terme plus
    // général : c'est ce qui fait que « moto enduro » trouve « Enduro ».
    // ⚠️ Ça ne crée aucun niveau visible — le libellé du terme général n'est
    // jamais affiché à côté du résultat.
    liste.forEach(function (p) {
      var sup = p.broader && parId[p.broader] ? parId[p.broader].nLabel : "";
      p.foin = (p.nLabel + " " + p.nAliases.join(" ") + " " + sup + " " + norme(p.id)).trim();
      p.foinSing = p.foin.split(" ").map(singulier).join(" ");
    });

    // Index par préfixe de 3 lettres. À 1 900 entrées un balayage complet
    // suffirait ; à 20 000 il ne suffirait plus, et l'index se règle
    // maintenant — pas le jour où la frappe devient poussive sur un téléphone.
    var index = Object.create(null);
    liste.forEach(function (p, i) {
      var vus = Object.create(null);
      p.foinSing.split(" ").forEach(function (m) {
        if (!m) return;
        var cle = m.slice(0, 3);
        if (vus[cle]) return;
        vus[cle] = 1;
        (index[cle] || (index[cle] = [])).push(i);
      });
    });

    return {
      liste: liste, parId: parId, index: index,
      related: paquet.related || [],
      canoniques: paquet.canoniques || [],
      version: paquet.version || "v1",
    };
  }

  // Repli hors ligne : le socle embarqué (`PASSIONS`, app-01), les passions du
  // compte et les récentes. La recherche fonctionne alors sur une poignée
  // d'entrées au lieu de 1 900 — dégradé, mais jamais un écran vide.
  function repliHorsLigne() {
    var lignes = [];
    var vus = Object.create(null);
    function pousser(id, label, emoji, color) {
      if (!id || vus[id]) return;
      vus[id] = 1;
      lignes.push([id, label || id, emoji || "✨", color || "#8b5cf6", [], null, 0, 0]);
    }
    try {
      if (typeof PASSIONS !== "undefined" && Array.isArray(PASSIONS)) {
        PASSIONS.forEach(function (p) { pousser(p.id, p.label, p.emoji, p.color); });
      }
    } catch (e) {}
    // ⚠️ `state` vaut `null` avant `loadState()` : on teste la VALEUR, pas le
    // seul `typeof` (piège ① de l'en-tête).
    try {
      var s = (typeof state !== "undefined") ? state : null;
      var profils = (s && s.user && s.user.profiles) || [];
      profils.forEach(function (pr) {
        if (pr && pr.passion) pousser(pr.passion, pr.label || pr.passion, pr.emoji, pr.color);
      });
    } catch (e) {}
    recentes().forEach(function (r) { pousser(r.id, r.label, r.emoji, r.color); });
    return { schema: 1, version: "repli", passions: lignes, related: [], canoniques: [] };
  }

  // ⚠️ UN ÉCHEC NE SE MÉMOÏSE PAS (2026-09-02, revue adversariale). Tant que
  // `charger()` ne partait qu'au geste explicite d'ouverture du sélecteur, un
  // fetch raté ne coûtait qu'un repli hors ligne à ce geste-là. Depuis qu'il part
  // TOUT SEUL au démarrage, un réseau coupé au mauvais moment — typiquement juste
  // après un déploiement, quand le service worker vient de vider son cache et que
  // `data/passions-v1.json` n'y est pas pré-caché — verrouillait le repli pour
  // TOUTE la session : la promesse résolue restait en cache, et même ouvrir le
  // sélecteur ne retentait rien. On relâche donc la mémoïsation quand le repli a
  // servi, pour qu'un appel ultérieur reparte sur le réseau.
  function charger() {
    if (promesse) return promesse;
    promesse = new Promise(function (resoudre) {
      var url = racineData();
      // ⚠️ L'URL PORTE LA RELEASE, ET SANS ÇA LE CACHE DURABLE POUVAIT FIGER UN
      // FICHIER PÉRIMÉ POUR TOUTE UNE RELEASE. `data/passions-v1.json` n'est ni
      // `/`, ni `/media/*`, ni un `.js` : il tombe dans la DERNIÈRE branche du
      // service worker, en stale-while-revalidate (`return cached || network`,
      // sw.js). Au premier démarrage qui suit un déploiement, l'ancien SW
      // contrôle encore la page pendant que le nouveau s'installe : il rend la
      // copie de la release PRÉCÉDENTE, avec un HTTP 200 parfaitement valide —
      // et l'écriture ci-dessous la rangeait sous la clé de la release COURANTE.
      // À partir de là `idbPassionsLoad` la sert à chaque session et le réseau
      // n'est plus JAMAIS interrogé : les passions créées depuis l'app
      // disparaissent de la recherche et retombent en « ✨ Passion ». Avant ce
      // lot la même fenêtre coûtait UNE session (le SWR se rafraîchissait) ; le
      // cache durable en faisait une release entière.
      // Le paramètre change la clé de cache du SW, donc l'entrée de la release
      // précédente ne peut plus répondre. Hors artefact il n'y a pas de release
      // → URL inchangée, comportement d'avant à l'octet près.
      try {
        var _rel = (typeof window.idbPassionsRelease === "function") ? window.idbPassionsRelease() : "";
        if (_rel) url += (url.indexOf("?") === -1 ? "?" : "&") + "r=" + encodeURIComponent(_rel);
      } catch (e) {}
      var fini = false;
      function termine(paquet, horsLigne) {
        if (fini) return;
        fini = true;
        try { DONNEES = construireIndex(paquet); DONNEES.horsLigne = !!horsLigne; }
        catch (e) { journal("index", e); DONNEES = construireIndex(repliHorsLigne()); DONNEES.horsLigne = true; }
        if (DONNEES && DONNEES.horsLigne) promesse = null;   // retentable
        resoudre(DONNEES);
        // ⚠️ LE REPEINT APPARTIENT À `charger()`, PAS À SES APPELANTS.
        // `evaluerBesoinDeNoms` sort en tête sur `pret()` : dès qu'un AUTRE
        // chargeur a gagné la course — la page « Rechercher » ouverte pendant
        // que l'hydratation traîne, par exemple —, la chaîne d'auto-détection
        // ne repeint plus JAMAIS, et le rail du Fil comme celui du Profil
        // gardent leurs « ✨ Passion » pour toute la session, référentiel
        // pourtant chargé. Porté ici, tout chargeur présent ou futur l'obtient.
        // Idempotent : les trois invalidations de cache sont des mises à null.
        try { _essaisRepeint = 0; repeindreLesRails(); } catch (e) { journal("repeint_apres_charge", e); }
      }
      // ⚠️ CACHE DURABLE AVANT LE RÉSEAU (2026-09-19). 568 ko pour 5 001
      // passions, retéléchargés à chaque session : le service worker ne
      // pré-cache pas ce fichier (voir le commentaire du repli, plus haut).
      // Le cache est clé sur la RELEASE SERVIE (`idbPassionsLoad`) : même commit
      // déployé ⇒ même fichier, donc un succès de cache dispense entièrement du
      // réseau, sans aucune devinette de fraîcheur. Hors artefact (serve local,
      // bancs) il n'y a pas de release → `idbPassionsLoad` rend `null` et on
      // part sur le réseau exactement comme avant.
      //
      // ⚠️ ON N'ÉCRIT LE CACHE QUE SUR LA BRANCHE RÉSEAU RÉUSSIE. Y verser un
      // repli hors ligne installerait les 19 passions du socle comme référentiel
      // pour tous les démarrages suivants, sur une coupure d'une seconde — la
      // faute exacte du 2026-09-10 (« le rejeu RÉTRÉCISSAIT la liste blanche »).
      // Le repli reste par ailleurs non mémoïsé (`promesse = null`), donc
      // retentable.
      //
      // ⚠️ LE CACHE NE DOIT PAS POUVOIR BLOQUER LE DÉMARRAGE : `idbPassionsLoad`
      // est déjà borné par le délai d'ouverture de `idb-store.js` (3 s, et un
      // échec n'y est jamais mémorisé), et toute exception retombe sur le
      // réseau. Une base indisponible (mode privé strict) est indiscernable
      // d'un cache vide, ce qui est le bon sens de l'échec ici.
      function depuisReseau() {
        try {
          fetch(url, { credentials: "omit" })
            .then(function (r) {
              if (!r.ok) throw new Error("HTTP " + r.status);
              return r.json();
            })
            .then(function (j) {
              termine(j, false);
              // Le cache est optionnel — une écriture ratée ne casse rien — mais
              // elle ne doit pas s'évanouir : sans trace, un cache qui n'écrit
              // jamais rien ressemble à un cache qui fonctionne (on retéléchargerait
              // 568 ko à chaque session sans que personne ne le sache).
              try {
                if (typeof window.idbPassionsSave === "function") {
                  window.idbPassionsSave(j).then(function (ok) {
                    if (!ok) journal("cache_ecriture_refusee", new Error("idbPassionsSave a rendu false"));
                  }, function (e2) { journal("cache_ecriture", e2); });
                }
              } catch (e) { journal("cache_ecriture_sync", e); }
            })
            .catch(function (e) {
              echecChargement = true;
              journal("fetch", e);
              termine(repliHorsLigne(), true);
            });
        } catch (e) {
          echecChargement = true;
          journal("fetch_sync", e);
          termine(repliHorsLigne(), true);
        }
      }

      if (typeof window.idbPassionsLoad === "function") {
        var _cacheFini = false;
        // Le cache ne doit pas retarder le réseau s'il traîne : au-delà de ce
        // délai on part quand même, et un cache arrivé trop tard est ignoré
        // (`termine` est idempotent par son drapeau `fini`).
        // ⚠️ Ce délai n'est PAS le coût habituel : `boot()` ouvre déjà la base
        // au démarrage (`hydrateConvsFromIDB`), donc la lecture se fait en
        // général en quelques millisecondes sur une base déjà ouverte. Le cas
        // lent est le tout premier chargement d'un visiteur — et même là rien
        // n'est bloqué à l'écran : le socle embarqué est peint immédiatement,
        // le référentiel ne fait que s'y ajouter (fiche du 2026-09-12).
        var _minuteurCache = setTimeout(function () {
          if (_cacheFini) return;
          _cacheFini = true;
          depuisReseau();
        }, 1200);
        window.idbPassionsLoad().then(function (pq) {
          if (_cacheFini) return;
          _cacheFini = true; clearTimeout(_minuteurCache);
          if (pq) { termine(pq, false); return; }   // servi sans un octet de réseau
          depuisReseau();
        }).catch(function () {
          if (_cacheFini) return;
          _cacheFini = true; clearTimeout(_minuteurCache);
          depuisReseau();
        });
      } else {
        depuisReseau();
      }
    });
    return promesse;
  }

  function pret() { return !!DONNEES; }

  // ══════════════════════════════════════════════════════════════════════════
  // CLASSEMENT
  // Ordre imposé par la spécification, du meilleur au moins bon :
  //   0  correspondance exacte du libellé
  //   5  ALIAS exact
  //  10  libellé qui COMMENCE par la frappe
  //  30  alias qui commence par la frappe
  //  40  occurrence en milieu de libellé
  //  50  approximatif (tous les mots présents, ailleurs dans la botte de foin)
  //  (+2 quand la correspondance n'est obtenue qu'après repli au singulier)
  //
  // ⚠️ UN ÉCART ASSUMÉ À LA LETTRE DE LA SPÉCIFICATION, et pourquoi. Elle
  // énumère « début du libellé » AVANT « alias exact ». Appliqué tel quel,
  // taper « running » remontait « Running urbain » — un début de libellé —
  // devant « Course à pied », dont « running » est précisément l'alias exact.
  // Or la même spécification donne « running, jogging → Course à pied » comme
  // exemple de ce que la recherche doit faire. Les deux phrases se contredisent ;
  // on tranche pour l'exemple, qui dit l'intention : une correspondance EXACTE
  // sur la frappe entière — libellé ou alias — passe avant un simple préfixe.
  // puis, à score égal : popularité, puis usage récent, puis ordre du
  // référentiel.
  //
  // ⚠️ UN TERME TRÈS GÉNÉRAL EST RÉTROGRADÉ de 5 points à pertinence égale.
  // Sans ça, taper « moto » remonterait « Moto » devant « Motocross » — c'est
  // juste — mais taper « escalade » remontait la grande famille « Sport »
  // (qui porte « escalade » dans sa botte de foin) au même rang que la passion
  // « Escalade » elle-même. Le modèle est plat : à pertinence égale, c'est le
  // terme PRÉCIS qui gagne.
  // ══════════════════════════════════════════════════════════════════════════
  function scoreBrut(p, n, labels, aliases) {
    if (labels === n) return 0;
    for (var i = 0; i < aliases.length; i++) if (aliases[i] === n) return 5;
    if (labels.indexOf(n) === 0) return 10;
    for (var j = 0; j < aliases.length; j++) if (aliases[j].indexOf(n) === 0) return 30;
    if (labels.indexOf(n) > 0) return 40;
    return 99;
  }

  function score(p, n, nSing, motsQ) {
    // Le meilleur des deux pliages : la frappe telle quelle, et sa forme
    // repliée au singulier. La seconde reçoit +2, pour qu'une correspondance
    // exacte l'emporte toujours sur une correspondance obtenue par repli.
    var s = Math.min(
      scoreBrut(p, n, p.nLabel, p.nAliases),
      scoreBrut(p, nSing, p.sLabel, p.sAliases) + 2
    );
    if (s < 99) return s;
    // Approximatif : tous les mots de la frappe se retrouvent, dans le
    // désordre, dans la botte de foin. C'est ce qui fait marcher « photo
    // astro » et « moto enduro ».
    for (var k = 0; k < motsQ.length; k++) {
      if (p.foinSing.indexOf(motsQ[k]) < 0) return 99;
    }
    return 50;
  }

  function candidats(motsQ) {
    if (!DONNEES) return [];
    var liste = DONNEES.liste;
    // Un mot de moins de 3 lettres ne peut pas passer par l'index de préfixes :
    // on balaye. Le cas est rare et le résultat est plafonné de toute façon.
    var plusPetit = null;
    for (var i = 0; i < motsQ.length; i++) {
      var m = motsQ[i];
      if (m.length < 3) return liste;
      var seau = DONNEES.index[m.slice(0, 3)];
      if (!seau) return [];                       // un mot introuvable = zéro résultat
      if (!plusPetit || seau.length < plusPetit.length) plusPetit = seau;
    }
    if (!plusPetit) return liste;
    return plusPetit.map(function (i) { return liste[i]; });
  }

  function rangRecence(id) {
    var r = recentes();
    for (var i = 0; i < r.length; i++) if (r[i].id === id) return i;
    return 999;
  }

  function chercher(q, options) {
    options = options || {};
    var limite = options.limite || 20;
    var exclure = options.exclure || null;      // Set ou tableau d'identifiants
    var exclu = Object.create(null);
    if (exclure) (exclure.forEach ? exclure : []).forEach(function (id) { exclu[id] = 1; });

    if (!DONNEES) return [];
    var n = norme(q);
    if (!n) return suggestions(limite, exclure);

    var motsQ = mots(q).map(singulier);
    var nSing = motsQ.join(" ");
    var pool = candidats(motsQ);
    var trouves = [];
    for (var i = 0; i < pool.length; i++) {
      var p = pool[i];
      if (exclu[p.id]) continue;
      var s = score(p, n, nSing, motsQ);
      if (s >= 99) continue;
      trouves.push({ p: p, s: s + (p.is_broad ? 5 : 0) });
      // On ne borne pas la collecte : le tri doit voir tous les candidats,
      // sinon un résultat exact arrivé tard serait jeté avant d'être classé.
    }
    trouves.sort(function (a, b) {
      if (a.s !== b.s) return a.s - b.s;
      if (a.p.popularity !== b.p.popularity) return b.p.popularity - a.p.popularity;
      var ra = rangRecence(a.p.id), rb = rangRecence(b.p.id);
      if (ra !== rb) return ra - rb;
      return a.p.label.localeCompare(b.p.label, "fr");
    });
    return trouves.slice(0, limite).map(function (x) { return x.p; });
  }

  // ══════════════════════════════════════════════════════════════════════════
  // RECHERCHE SERVEUR — indexée, plafonnée, annulable
  // ⚠️ ELLE N'EST PAS OBLIGATOIRE. Tant que la migration n'est pas appliquée,
  // `rechercher_passions` n'existe pas : la fonction bascule alors DÉFINITIVEMENT
  // sur le local pour la session, sans réessayer à chaque frappe.
  // ══════════════════════════════════════════════════════════════════════════
  var serveurIndisponible = false;
  var cacheServeur = Object.create(null);      // frappe normalisée → résultats
  var CACHE_MAX = 40;

  // ⚠️ SOUS TROIS CARACTÈRES, ON NE DEMANDE RIEN AU SERVEUR — ET C'EST UN
  // GESTE DE CAPACITÉ, PAS UNE MICRO-OPTIMISATION (mesuré le 2026-09-20 contre
  // la production, cinq répétitions à chaud) :
  //
  //     1 lettre  →  80 à 133 ms      3 lettres →  0,6 à 8,5 ms
  //     2 lettres →  15 à  51 ms      4+        →  0,4 à 2,9 ms
  //
  // Comme la recherche part à CHAQUE frappe (anti-rebond 160 ms), tout mot tapé
  // traversait d'abord son pire cas. Mesuré sur la frappe de mots entiers : les
  // deux premières lettres pèsent 81 % à 97 % du coût serveur du mot
  // (« guitare » : 106 ms sur 109).
  //
  // ⚠️ LA CAUSE EST LA SÉLECTIVITÉ, PAS L'INDEX — et la première rédaction de
  // ce commentaire disait le contraire (« pg_trgm ne peut extraire aucun
  // trigramme sous trois caractères, l'index décroche »). C'est `audit-passio`
  // qui a demandé la mesure, et le plan réel de la production la donne, pour
  // `q = 'a'` :
  //
  //     Seq Scan on passions   rows=4626   (Rows Removed by Filter: 383)
  //       SubPlan 1  Function Scan on unnest   loops=4263
  //       SubPlan 2  Function Scan on unnest   loops=4263
  //     Execution Time: 297 ms
  //
  // `recherche like '%a%'` matche 92 % du catalogue : le balayage est le BON
  // plan, et ce qui coûte, c'est l'expression de SCORE — deux `unnest(aliases)`
  // + `unaccent_immutable` par ligne retenue, soit 4 263 fois deux — puis le
  // tri. Un index parfait n'y changerait rien : il faudrait quand même noter
  // 4 626 lignes. **On ne répare pas ça avec un index, on cesse de poser la
  // question.**
  //
  // ⚠️ ON NE PERD RIEN, et c'est ce qui rend le plancher acceptable : la
  // recherche LOCALE couvre déjà ces frappes, immédiatement et hors ligne, et
  // `chercherAsync` la rend telle quelle dès que le serveur ne complète pas. Le
  // serveur n'apporte que la sous-chaîne au milieu d'un mot et le flou — deux
  // choses qui n'ont aucun sens sur une ou deux lettres.
  //
  // ⚠️ LES QUATRE PASSIONS À NOM COURT RESTENT TROUVABLES (mesuré en base :
  // C++, C#, Go, DJ — les seules de moins de 3 caractères sur 5 009). Le local
  // les rend, et par PRÉFIXE, qui est justement la bonne réponse à « dj ». Ne
  // pas « réparer » ce plancher en le descendant à 2 pour elles.
  // ⚠️ POINT OUVERT, NOMMÉ : `creer_passion` accepte un libellé normalisé de
  // DEUX caractères. Une passion ainsi créée serait trouvable par son auteur
  // (`injecterPassion` l'ajoute au référentiel en mémoire) et invisible aux
  // autres jusqu'à la régénération du JSON, puisque le serveur n'est plus
  // interrogé. Zéro cas aujourd'hui — les quatre libellés courts sont tous
  // curés — et rien ne garde cet invariant.
  //
  // ⚠️ IL N'Y A PAS DE REPLI SERVEUR MOINS CHER, mesuré aussi : une recherche
  // par préfixe (`normalized_label like 'a%'` + alias) coûte 68 à 75 ms, la
  // base étant en collation `en_US.UTF-8` — un btree n'y sert pas un
  // `LIKE 'x%'` — et `unaccent_immutable` y est appelée par alias et par ligne.
  // Le bon geste n'est pas de chercher autrement, c'est de ne pas demander.
  var LONGUEUR_MIN_SERVEUR = 3;

  function serveurUtilisable() {
    if (serveurIndisponible) return false;
    try { return typeof supa !== "undefined" && !!supa && !!window._supaReal; } catch (e) { return false; }
  }

  function chercherServeur(q, limite) {
    var n = norme(q);
    if (!n) return Promise.resolve(null);
    // Le plancher se prend sur la frappe NORMALISÉE, jamais sur `q` brut : « é »
    // et «  a  » deviennent « e » et « a », et c'est cette forme-là que le
    // serveur recevrait.
    if (n.length < LONGUEUR_MIN_SERVEUR) return Promise.resolve(null);
    if (cacheServeur[n]) return Promise.resolve(cacheServeur[n]);
    if (!serveurUtilisable()) return Promise.resolve(null);
    return supa.rpc("rechercher_passions", { q: q, lim: limite || 20 })
      .then(function (r) {
        if (r && r.error) {
          // 404 sur la fonction = migration non appliquée. On cesse de demander.
          serveurIndisponible = true;
          journal("rpc", r.error.message || r.error);
          return null;
        }
        var lignes = (r && r.data) || [];
        var out = lignes.map(function (x) {
          var local = DONNEES && DONNEES.parId[x.id];
          return local || { id: x.id, label: x.label, emoji: x.emoji || "✨", color: x.color, aliases: [], broader: null, popularity: x.popularity || 0, is_broad: false };
        });
        var cles = Object.keys(cacheServeur);
        if (cles.length > CACHE_MAX) delete cacheServeur[cles[0]];
        cacheServeur[n] = out;
        return out;
      })
      .catch(function (e) { serveurIndisponible = true; journal("rpc_catch", e); return null; });
  }

  // Le point d'entrée de l'interface : local d'abord (immédiat, hors ligne
  // compris), serveur ensuite s'il répond mieux. L'appelant reçoit un premier
  // résultat sans attendre le réseau.
  function chercherAsync(q, options) {
    options = options || {};
    return charger().then(function () {
      var local = chercher(q, options);
      if (!options.serveur || !serveurUtilisable()) return local;
      return chercherServeur(q, options.limite || 20).then(function (dist) {
        if (!dist || !dist.length) return local;
        return fusionner(q, local, dist, options);
      });
    });
  }

  // ══════════════════════════════════════════════════════════════════════════
  // FUSION LOCAL + SERVEUR — LE CLASSEMENT APPARTIENT AU NAVIGATEUR
  // ──────────────────────────────────────────────────────────────────────────
  // ⚠️ DÉFAUT MESURÉ EN CI LE 2026-09-01, ET IL A FALLU QUE LA MIGRATION SOIT
  // APPLIQUÉE POUR LE VOIR. Le code prenait le classement du SERVEUR tel quel
  // dès qu'il répondait. Or les deux barèmes ne coïncident pas : sur
  // « guitares », le navigateur remonte « Guitare » (repli au singulier, pénalité
  // +2 sur les autres) et `rechercher_passions` remonte « Guitare électrique ».
  //
  // Le vrai problème n'est pas de savoir lequel a raison — les deux résultats
  // sont pertinents. C'est que l'ORDRE CHANGEAIT selon que la requête réseau
  // avait répondu ou non : même frappe, même appareil, deux écrans différents.
  // Un utilisateur sur réseau lent voyait un classement, le même sur Wi-Fi en
  // voyait un autre.
  //
  // Le serveur sert donc à ce qu'il fait le mieux — RETROUVER dans tout le
  // catalogue, y compris ce que l'index local par préfixe ne rattrape pas — et
  // le navigateur reste la SEULE autorité sur l'ordre. Un seul barème, appliqué
  // à un seul endroit : c'est aussi ce qui évite qu'ils redivergent au premier
  // ajustement de l'un des deux.
  //
  // ⚠️ Une passion rendue par le serveur mais ABSENTE du référentiel local est
  // conservée, à la fin : elle est réelle (la base fait foi), simplement plus
  // récente que le JSON embarqué. La jeter ferait disparaître une passion
  // publiable — l'inverse de ce que la recherche serveur apporte.
  // ══════════════════════════════════════════════════════════════════════════
  function fusionner(q, local, dist, options) {
    options = options || {};
    var limite = options.limite || 20;
    var exclu = Object.create(null);
    if (options.exclure && options.exclure.forEach) options.exclure.forEach(function (id) { exclu[id] = 1; });

    var n = norme(q);
    var motsQ = mots(q).map(singulier);
    var nSing = motsQ.join(" ");

    var vus = Object.create(null);
    var classables = [];      // connues du référentiel local → notées ici
    var inconnues = [];       // venues du serveur seul → gardées telles quelles

    function ajouter(p) {
      if (!p || !p.id || vus[p.id] || exclu[p.id]) return;
      vus[p.id] = 1;
      var connue = DONNEES && DONNEES.parId[p.id];
      if (connue) classables.push({ p: connue, s: score(connue, n, nSing, motsQ) + (connue.is_broad ? 5 : 0) });
      else inconnues.push(p);
    }
    local.forEach(ajouter);
    dist.forEach(ajouter);

    classables.sort(function (a, b) {
      if (a.s !== b.s) return a.s - b.s;
      if (a.p.popularity !== b.p.popularity) return b.p.popularity - a.p.popularity;
      var ra = rangRecence(a.p.id), rb = rangRecence(b.p.id);
      if (ra !== rb) return ra - rb;
      return a.p.label.localeCompare(b.p.label, "fr");
    });
    return classables.map(function (x) { return x.p; }).concat(inconnues).slice(0, limite);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // SUGGESTIONS, RÉCENTES, ACCÈS UNITAIRE
  // ══════════════════════════════════════════════════════════════════════════
  function suggestions(limite, exclure) {
    if (!DONNEES) return [];
    var exclu = Object.create(null);
    if (exclure && exclure.forEach) exclure.forEach(function (id) { exclu[id] = 1; });
    var out = [];
    var rec = recentes();
    for (var i = 0; i < rec.length && out.length < (limite || 12); i++) {
      var p = DONNEES.parId[rec[i].id];
      if (p && !exclu[p.id]) { out.push(p); exclu[p.id] = 1; }
    }
    // ⚠️ ON ALTERNE PRÉCIS ET GÉNÉRAL, en commençant par un terme PRÉCIS.
    // Trié par popularité seule, le repos affichait « Sport · Sports de combat
    // · Sports collectifs · Musique… » : rien que des grandes familles, ce qui
    // réapprend exactement ce que ce lot défait — l'idée qu'il faut d'abord
    // choisir une catégorie. Voir « Enduro » et « Astrophotographie » dès
    // l'écran d'accueil est ce qui dit, sans un mot d'explication, que tout est
    // au même niveau.
    var pop = DONNEES.liste.filter(function (p) { return p.popularity >= 1000 && !exclu[p.id]; });
    var precis = pop.filter(function (p) { return !p.is_broad; });
    var larges = pop.filter(function (p) { return p.is_broad; });
    var max = limite || 12;
    for (var j = 0; out.length < max && (j < precis.length || j < larges.length); j++) {
      if (precis[j] && out.length < max) out.push(precis[j]);
      if (larges[j] && out.length < max) out.push(larges[j]);
    }
    return out;
  }

  // ⚠️ LES PASSIONS CRÉÉES À L'INSTANT SONT CONSULTÉES MÊME SANS RÉFÉRENTIEL.
  // `_creees` double `DONNEES.parId` parce que le référentiel peut n'avoir
  // jamais été chargé (une passion créée depuis une surface qui n'a pas ouvert
  // la recherche) : sans lui, `passionById` (app-02) retombait sur le générique
  // et la passion qu'on venait de créer s'affichait « ✨ Passion ». Défaut
  // mesuré par le verrou ① le 2026-09-08, pas supposé.
  var _creees = Object.create(null);

  function parId(id) { return (DONNEES && DONNEES.parId[id]) || _creees[id] || null; }
  function existe(id) { return !!parId(id); }

  // Combien de passions le référentiel connaît-il RÉELLEMENT.
  // ⚠️ C'est un chemin de RENDU : la page « Rechercher » annonce ce nombre, et
  // elle ne peut pas passer par `_etat()`, réservé aux tests et au diagnostic.
  // Rend 0 tant que le référentiel n'est pas chargé — l'appelant doit alors se
  // TAIRE, jamais inventer un ordre de grandeur : c'est faute de l'avoir dit que
  // « on est censé avoir 5 000 passions » a pu tenir sans démenti.
  function taille() { return DONNEES ? DONNEES.liste.length : 0; }

  // Le référentiel servi est-il le REPLI hors ligne ?
  // ⚠️ CHEMIN DE RENDU, comme `taille()` — et pour la même raison : `_etat()`
  // est réservé aux tests. Une surface qui annonce un NOMBRE ou qui propose une
  // SÉLECTION doit pouvoir distinguer les 5 001 passions du repli, qui n'en
  // porte qu'une vingtaine (socle + profils + récentes, toutes à `popularity: 0`,
  // donc invisibles pour `suggestions()`). Sans cette question, la page
  // « Rechercher » annonçait « un aperçu parmi 21 passions » — un nombre
  // inventé présenté comme mesuré, très exactement le défaut qu'elle répare.
  function horsLigne() { return !!(DONNEES && DONNEES.horsLigne); }

  function recentes() {
    try {
      var v = JSON.parse(localStorage.getItem(CLE_RECENTES) || "[]");
      return Array.isArray(v) ? v.filter(function (x) { return x && x.id; }) : [];
    } catch (e) { return []; }
  }

  // ⚠️ On mémorise l'IDENTIFIANT et son libellé, jamais la frappe qui y a mené.
  function noterUtilisation(id) {
    try {
      var p = parId(id);
      var l = recentes().filter(function (x) { return x.id !== id; });
      l.unshift({ id: id, label: (p && p.label) || id, emoji: (p && p.emoji) || "✨", color: p && p.color });
      localStorage.setItem(CLE_RECENTES, JSON.stringify(l.slice(0, MAX_RECENTES)));
    } catch (e) { journal("recentes", e); }
  }

  // Passions liées — sert à SUGGÉRER, jamais à filtrer, et rien à l'écran ne
  // nomme la relation.
  function liees(id, limite) {
    if (!DONNEES) return [];
    var out = [];
    (DONNEES.related || []).forEach(function (r) {
      if (r[0] === id && DONNEES.parId[r[1]]) out.push({ p: DONNEES.parId[r[1]], w: r[2] });
      else if (r[1] === id && DONNEES.parId[r[0]]) out.push({ p: DONNEES.parId[r[0]], w: r[2] });
    });
    out.sort(function (a, b) { return b.w - a.w; });
    return out.slice(0, limite || 6).map(function (x) { return x.p; });
  }

  // ══════════════════════════════════════════════════════════════════════════
  // DEMANDES D'AJOUT — « Demander l'ajout de « X » »
  // ⚠️ UNE DEMANDE DE COMPTE EST RÉSOLUE PAR LE SERVEUR, DANS LE MÊME INSERT
  // (2026-11-04, migrations/migration_passion_requests_recursion_2026-11-04.sql).
  // `trg_passion_request_auto` la confie à `creer_passion` — qui CRÉE la passion
  // (une des trois créations du compte) ou rend l'existante —, la rattache dans
  // `user_passions` et pose `status = 'approved'`. Elle devient donc une passion
  // PUBLIABLE, et le client la traite exactement comme une création : injection
  // au référentiel en mémoire, `enregistrerPassionCanonique` (app-02, seule
  // autorité de publication), sélection. Sans ça, le prochain enregistrement des
  // passions (`_supaSavePassionStateMaintenant`, app-08), qui réécrit
  // `profiles.passions` depuis l'état LOCAL et retire de `user_passions` tout ce
  // qui y manque, défaisait en silence le rattachement fait par le serveur.
  // ⚠️ SANS COMPTE RÉEL, RIEN NE PART (`uidReel()`, jamais `MY_UID`, qu'un
  // visiteur porte en `u_<aléatoire>`) : la demande reste notée sur l'appareil,
  // et AUCUN rejeu n'existe — l'écran ne promet donc jamais qu'elle « partira ».
  // ══════════════════════════════════════════════════════════════════════════
  var CLE_DEMANDES = "passio_passions_demandes";

  // ⚠️ PRÉREQUIS CLIENT de la migration du 2026-11-04
  // (`-- PREREQUIS-CLIENT: passion_requests:reponse-lue`) : `scripts/appliquer-migration.mjs`
  // refuse d'écrire en production tant que la page SERVIE ne porte pas cette
  // chaîne — l'ancien client affichait « en vérification » sur une demande que
  // le serveur approuve désormais, et la défaisait au prochain enregistrement.
  // La renommer, c'est renommer la ligne de la migration (verrou :
  // tests/unit/barriere-migration.test.mjs ④).
  var REPONSE_DEMANDE_LUE = "passion_requests:reponse-lue";

  function demandes() {
    try {
      var v = JSON.parse(localStorage.getItem(CLE_DEMANDES) || "[]");
      return Array.isArray(v) ? v : [];
    } catch (e) { return []; }
  }

  // Avant de créer quoi que ce soit : normaliser, chercher les alias, chercher
  // les approchants. Rend `{ doublon }` quand le terme existe déjà — la
  // spécification l'exige, et sans ça le référentiel se remplirait de variantes.
  function analyserDemande(texte) {
    var n = norme(texte);
    if (!n || n.length < 2) return { valide: false, motif: "trop_court" };
    if (n.length > 60) return { valide: false, motif: "trop_long" };
    var proches = chercher(texte, { limite: 5 });
    // ⚠️ LE REPLI AU SINGULIER COMPTE COMME UN DOUBLON. « guitares » et
    // « randonnées » sont affichés juste au-dessus du bouton par la recherche
    // (qui, elle, replie au singulier) : sans ce repli ici, on créait dans le
    // référentiel COMMUN un doublon de l'entrée qu'on venait de montrer.
    var nSing = n.split(" ").map(singulier).join(" ");
    var exact = proches.filter(function (p) {
      if (p.nLabel === n || p.sLabel === nSing) return true;
      for (var i = 0; i < p.nAliases.length; i++) if (p.nAliases[i] === n) return true;
      for (var j = 0; j < p.sAliases.length; j++) if (p.sAliases[j] === nSing) return true;
      return false;
    })[0] || null;
    return { valide: true, texte: String(texte).trim(), normalise: n, doublon: exact, proches: proches };
  }

  function noterStatutDemande(normalise, statut) {
    try {
      var l = demandes();
      for (var i = 0; i < l.length; i++) if (l[i] && l[i].normalise === normalise) l[i].status = statut;
      localStorage.setItem(CLE_DEMANDES, JSON.stringify(l));
    } catch (e) { journal("demande_locale", e); }
  }

  // Le libellé que `creer_passion` écrit pour un nom NOUVEAU : espaces repliés,
  // 60 caractères au plus, première lettre en capitale. Sert de repli quand la
  // passion ne se relit pas après coup.
  function libelleServeur(texte) {
    var b = String(texte || "").trim().replace(/\s+/g, " ").slice(0, 60);
    return b.charAt(0).toUpperCase() + b.slice(1);
  }

  // Un refus de demande, NOMMÉ. Le code SQLSTATE dit qui a refusé : la garde ou
  // la policy (42501, l'indice « quota » pour les 5 demandes par 24 h), l'index
  // unique (23505), `creer_passion` (22023 pour un nom refusé, 53400 au plafond
  // des créations). Le texte anglais de la base ne se montre jamais.
  function motifDemande(err) {
    var code = String((err && err.code) || "");
    var texte = String((err && err.message) || "") + " " + String((err && err.details) || "") + " " + String((err && err.hint) || "");
    var m = motifErreur(texte);
    if (m) return m;
    if (code === "42501") return /quota/i.test(texte) ? "trop_de_demandes" : "demande_refusee";
    if (code === "23505") return "deja_demandee";
    if (code === "53400") return "quota_creation";
    if (code === "22023") return "nom_invalide";
    try { if (typeof estEchecReseau === "function" && estEchecReseau(err)) return "hors_ligne"; } catch (e) {}
    return "serveur_indisponible";
  }

  // La passion qu'a rendue le serveur, prête à être choisie : connue du
  // référentiel en mémoire, ou relue (la réponse de l'INSERT ne la porte pas :
  // une passion que `creer_passion` vient d'écrire n'est pas visible de la même
  // instruction). Faute de relecture, le libellé que le serveur a écrit.
  function passionResolue(id, a) {
    function retenir(p) {
      noterUtilisation(p.id);
      // Publiable TOUT DE SUITE, comme une création : `estPassionCanonique`
      // (app-02) est la seule autorité de publication.
      try { if (typeof enregistrerPassionCanonique === "function") enregistrerPassionCanonique(p.id); } catch (e) {}
      return p;
    }
    var connue = parId(id);
    if (connue) return Promise.resolve(retenir(connue));
    var repli = { id: id, label: libelleServeur(a.texte), emoji: "✨", color: "#7c3aed" };
    try {
      return supa.from("passions").select("id,label,emoji,color").eq("id", id)
        .then(function (r) {
          var l = (r && !r.error && r.data && r.data[0]) || null;
          return retenir(injecterPassion(l && l.id === id ? l : repli));
        })
        .catch(function (e) { journal("demande_relecture", e); return retenir(injecterPassion(repli)); });
    } catch (e) {
      journal("demande_relecture_sync", e);
      return Promise.resolve(retenir(injecterPassion(repli)));
    }
  }

  // Rend TOUJOURS une promesse d'un objet, jamais un rejet :
  //   { approuvee: true, passion }        → le serveur l'a résolue : elle est à soi
  //   { envoyee: true }                   → partie, en attente côté serveur
  //   { envoyee: false, erreur: <motif> } → refusée (motif nommé), ou partie en échec
  //   { envoyee: false, raison }          → pas partie : sans compte, hors ligne
  function deposerDemande(texte) {
    var a = analyserDemande(texte);
    if (!a.valide) return Promise.resolve(a);
    if (a.doublon) return Promise.resolve(a);
    var enregistrement = {
      id: "pr_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      label: a.texte, normalise: a.normalise, status: "pending", createdAt: Date.now(),
    };
    try {
      var l = demandes().filter(function (d) { return d.normalise !== a.normalise; });
      l.unshift(enregistrement);
      localStorage.setItem(CLE_DEMANDES, JSON.stringify(l.slice(0, 50)));
    } catch (e) { journal("demande_locale", e); }
    function rendre(extra) { return Object.assign({}, a, { enregistrement: enregistrement }, extra); }

    // ⚠️ UN VRAI COMPTE, OU RIEN NE PART. `MY_UID` porte un `u_<aléatoire>` pour
    // tout visiteur : l'INSERT partait alors en production sous le jeton anon —
    // les 158 refus en 500 du 2026-11-04 étaient ceux-là.
    var uid = uidReel();
    if (!uid) return Promise.resolve(rendre({ envoyee: false, raison: "sans_compte" }));
    if (!serveurUtilisable()) return Promise.resolve(rendre({ envoyee: false, raison: "hors_ligne" }));

    // On LIT la réponse : le SDK Supabase ne lève pas sur un refus, et une
    // écriture non lue « réussit » à l'écran. `.select()` fait rendre la ligne
    // écrite — c'est elle qui dit si le serveur a résolu la demande.
    try {
      return supa.from("passion_requests")
        .insert({ user_id: uid, label: a.texte, normalized_label: a.normalise, status: "pending" })
        .select("status,resolved_passion_id")
        .then(function (r) {
          if (r && r.error) {
            var motif = motifDemande(r.error);
            journal("demande_serveur", String(r.error.code || "") + " " + motif);
            return rendre({ envoyee: false, erreur: motif });
          }
          var ligne = (r && r.data && r.data[0]) || null;
          journal(REPONSE_DEMANDE_LUE, (ligne && ligne.status) || "sans_ligne");
          if (ligne && ligne.status) noterStatutDemande(a.normalise, ligne.status);
          if (!ligne || ligne.status !== "approved" || !ligne.resolved_passion_id) return rendre({ envoyee: true });
          return passionResolue(ligne.resolved_passion_id, a).then(function (p) {
            return rendre({ envoyee: true, approuvee: true, cree: false, passion: p });
          });
        })
        .catch(function (e) {
          journal("demande_serveur_catch", e);
          var reseau = false;
          try { reseau = typeof estEchecReseau === "function" && estEchecReseau(e); } catch (_) {}
          return rendre({ envoyee: false, erreur: reseau ? "hors_ligne" : "serveur_indisponible" });
        });
    } catch (e) {
      journal("demande", e);
      return Promise.resolve(rendre({ envoyee: false, erreur: "serveur_indisponible" }));
    }
  }

  // ══════════════════════════════════════════════════════════════════════════
  // CRÉER UNE PASSION — lot creation_passion_v1 (2026-09-08)
  //
  // « Chacun peut créer une passion » : premier reproche des testeurs. Le
  // référentiel en contient 5 001, mais quand la recherche ne trouvait rien,
  // la seule issue était une DEMANDE (`deposerDemande` ci-dessus) — une entrée
  // « en vérification », jamais publiable. Une porte qui ne mène nulle part.
  // (Depuis le 2026-11-04, la demande d'un compte est résolue par le serveur et
  // revient comme une passion : voir l'en-tête des demandes.)
  //
  // ⚠️ LE CLIENT NE CHOISIT QUE LE NOM. L'identifiant, le statut, la source et
  // le pliage sont écrits par `creer_passion` (RPC `SECURITY DEFINER`,
  // migrations/migration_creation_passion_utilisateur.sql) : `public.passions`
  // reste en LECTURE SEULE pour un client, et le dédoublonnage comme les
  // plafonds sont tenus côté serveur — une garde d'affichage n'a jamais été
  // une garde.
  //
  // ⚠️ `MY_UID` NE PROUVE PAS QU'UN COMPTE EXISTE : `getMyUserId()` fabrique un
  // `u_<aléatoire>` pour TOUT visiteur. On exige un vrai uuid Supabase, comme
  // `admissionCompteReel()` — sinon l'appel part en production sous une
  // identité inexistante (défaut vécu le 2026-09-08 sur la porte 18+).
  //
  // ⚠️ LE REPLI N'EST JAMAIS UN ÉCHEC MUET : hors ligne, sans compte, ou tant
  // que la migration n'est pas appliquée, on retombe sur la DEMANDE — et
  // l'appelant l'apprend (`repli: "demande"`), pour le dire à l'écran.
  // ══════════════════════════════════════════════════════════════════════════
  var creationIndisponible = false;

  function uidReel() {
    try {
      var u = (typeof MY_UID !== "undefined" && MY_UID) ? String(MY_UID) : "";
      return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(u) ? u : null;
    } catch (e) { return null; }
  }

  function creationDisponible() {
    return !creationIndisponible && !!uidReel() && serveurUtilisable();
  }

  // Ajoute une passion au référentiel EN MÉMOIRE. Sans ça, la passion qu'on
  // vient de créer s'afficherait « ✨ Passion » (`passionById` retombe sur le
  // générique) et resterait introuvable dans la recherche locale jusqu'au
  // prochain démarrage — créée, puis invisible.
  function injecterPassion(ligne) {
    var p = {
      id: ligne.id, label: ligne.label, emoji: ligne.emoji || "✨",
      color: ligne.color || "#7c3aed", aliases: [], broader: null,
      popularity: ligne.popularity || 0, is_broad: false,
    };
    _creees[p.id] = p;
    if (!DONNEES) return p;
    if (DONNEES.parId[p.id]) return DONNEES.parId[p.id];
    p.nLabel = norme(p.label);
    p.nAliases = [];
    p.sLabel = p.nLabel.split(" ").map(singulier).join(" ");
    p.sAliases = [];
    p.foin = (p.nLabel + " " + norme(p.id)).trim();
    p.foinSing = p.foin.split(" ").map(singulier).join(" ");
    DONNEES.parId[p.id] = p;
    var i = DONNEES.liste.push(p) - 1;
    var vus = Object.create(null);
    p.foinSing.split(" ").forEach(function (m) {
      if (!m) return;
      var cle = m.slice(0, 3);
      if (vus[cle]) return;
      vus[cle] = 1;
      (DONNEES.index[cle] || (DONNEES.index[cle] = [])).push(i);
    });
    // Le cache de la recherche serveur ne connaît pas encore ce nom : le
    // garder ferait dire « aucune passion ne correspond » à la frappe qui
    // vient de la créer.
    cacheServeur = Object.create(null);
    return p;
  }

  function motifErreur(msg) {
    if (/auth_requise/.test(msg)) return "auth_requise";
    if (/nom_indisponible/.test(msg)) return "nom_indisponible";
    if (/nom_trop_long/.test(msg)) return "nom_trop_long";
    if (/nom_invalide/.test(msg)) return "nom_invalide";
    if (/quota_creation/.test(msg)) return "quota_creation";
    // Motifs de l'anti-abus du premier jet (rythme et volume) : la migration du
    // 2026-09-08 au soir les remplace par `quota_creation`, mais un client
    // déployé peut parler à une base pas encore migrée, et l'inverse.
    if (/quota_jour/.test(msg)) return "quota_jour";
    if (/quota_total/.test(msg)) return "quota_total";
    return "";
  }

  function replisurDemande(texte, a) {
    return deposerDemande(texte).then(function (r) {
      return Object.assign({}, a, r, { cree: false, repli: "demande" });
    });
  }

  // Rend TOUJOURS une promesse d'un objet, jamais un rejet :
  //   { cree: true,  passion }                → créée à l'instant
  //   { cree: false, passion, doublon }       → elle existait déjà, on la rend
  //   { cree: false, repli: "demande", … }    → repli sur la DEMANDE, avec ce que
  //                                              rend `deposerDemande` (passion
  //                                              approuvée, refus nommé, ou non partie)
  //   { cree: false, erreur: "<motif>" }      → refus serveur, motif nommé
  function creerPassion(texte, options) {
    options = options || {};
    var a = analyserDemande(texte);
    if (!a.valide) return Promise.resolve(Object.assign({}, a, { cree: false, erreur: a.motif }));
    if (a.doublon) return Promise.resolve(Object.assign({}, a, { cree: false, passion: a.doublon }));
    if (!creationDisponible()) return replisurDemande(texte, a);

    // ⚠️ LES ALIAS NE PARTENT QUE S'IL Y EN A, et c'est ce qui rend le lot
    // déployable AVANT sa migration. Envoyer `p_aliases` à une base qui ne
    // connaît que la forme à deux arguments fait répondre PostgREST « fonction
    // introuvable » (PGRST202) — donc, par la garde ci-dessous, un
    // verrouillage DÉFINITIF de la création pour toute la session, sur une
    // base parfaitement saine. Sans alias saisi, la charge utile est identique
    // à l'octet près à celle d'avant ce lot.
    var charge = { p_label: a.texte, p_emoji: options.emoji || null };
    var alias = (options.alias || []).filter(function (x) { return x && String(x).trim(); });
    if (alias.length) charge.p_aliases = alias.map(function (x) { return String(x).trim(); }).slice(0, 5);

    try {
      return supa.rpc("creer_passion", charge)
        .then(function (r) {
          if (r && r.error) {
            var msg = String((r.error.message || "") + " " + (r.error.details || "") + " " + (r.error.code || ""));
            journal("creer_passion", msg);
            var motif = motifErreur(msg);
            if (motif) return Object.assign({}, a, { cree: false, erreur: motif });
            // ⚠️ ON NE VERROUILLE QUE SUR « LA FONCTION N'EXISTE PAS », jamais
            // sur un hoquet. Verrouiller sur TOUTE erreur faisait qu'un 5xx ou
            // une coupure d'une seconde transformait toutes les créations
            // suivantes en demandes non publiables, jusqu'au rechargement —
            // une panne passagère devenue un blocage permanent, exactement le
            // défaut corrigé sur `_referentielPassions` le 2026-08-31.
            if (/PGRST202|42883|404|does not exist|schema cache/i.test(msg)) creationIndisponible = true;
            return replisurDemande(texte, a);
          }
          var ligne = (r && r.data && r.data[0]) || null;
          if (!ligne || !ligne.id) return replisurDemande(texte, a);
          var p = injecterPassion(ligne);
          noterUtilisation(p.id);
          // Création EFFECTIVE (pas un doublon rendu) : ce compte en est le
          // créateur — sa photo partagée est à lui (app-02, 2026-12-02).
          if (ligne.cree !== false) { try { if (typeof noterPassionCreeeParMoi === "function") noterPassionCreeeParMoi(p.id); } catch (e) {} }
          // Publiable TOUT DE SUITE : `estPassionCanonique` (app-02) est la
          // seule autorité de publication, et son cache serveur ne sera pas
          // rechargé de la session.
          try { if (typeof enregistrerPassionCanonique === "function") enregistrerPassionCanonique(p.id); } catch (e) {}
          // ⚠️ ON REMONTE LES ALIAS QUE LE SERVEUR A RETENUS, jamais ceux
          // qu'on a demandés : il écarte ceux qui percutent une passion
          // existante, et laisser croire qu'ils ont tous été gardés serait
          // un mensonge tranquille. `aliases` est absent tant que la migration
          // n'est pas appliquée — d'où le repli sur un tableau vide.
          return Object.assign({}, a, {
            cree: ligne.cree !== false, passion: p,
            aliasRetenus: Array.isArray(ligne.aliases) ? ligne.aliases : [],
          });
        })
        .catch(function (e) {
          // ⚠️ CATCH LARGE : il couvre AUSSI son propre `.then` (injection,
          // enregistrement canonique). On journalise donc toujours — sans quoi
          // une ReferenceError se lirait comme « pas de serveur » — et on ne
          // verrouille rien : le prochain essai doit pouvoir réussir.
          journal("creer_passion_catch", e);
          return replisurDemande(texte, a);
        });
    } catch (e) {
      journal("creer_passion_sync", e);
      return replisurDemande(texte, a);
    }
  }

  // ══════════════════════════════════════════════════════════════════════════
  // AMORÇAGE
  // Deux gestes : poser la classe racine (pour le CSS du lot), et n'AMENER LE
  // RÉFÉRENTIEL QUE S'IL MANQUE À L'ÉCRAN — les deux reposés sur
  // `passio:app-ready`, puisqu'en production le bloc app n'existe pas encore au
  // moment où ce fichier s'exécute (piège ②).
  //
  // ⚠️ LE RÉFÉRENTIEL NE SE CHARGE TOUJOURS PAS « AU DÉMARRAGE », et c'est un
  // invariant protégé par un test (`passions-plates.spec.js` ⑤ et ⑰ bis) :
  // 568 Ko sur le chemin critique pour une donnée dont la plupart des sessions
  // n'ont jamais besoin. Un compte qui ne vit que sur les 19 passions du socle
  // embarqué ne télécharge donc RIEN de plus qu'avant ce correctif.
  //
  // ⚠️ MAIS « JAMAIS AVANT LE SÉLECTEUR » ÉTAIT UN DÉFAUT VISIBLE. `passionById`
  // (app-02) résout d'abord le socle, puis interroge ce module — et rend
  // « ✨ Passion » quand il ne sait pas. Tant que `charger()` n'avait pas
  // tourné, `parId` rendait `null` pour les 5 001 passions du référentiel : une
  // passion venue de la recherche s'affichait en bulle GÉNÉRIQUE (« ✨ Passion »,
  // sans son nom) dans le rail du Fil, celui du Profil et le Studio, jusqu'à ce
  // que quelqu'un rouvre le sélecteur. Mesuré à l'écran par Benjamin le
  // 2026-09-02 : trois bulles « Passion » au milieu de passions bien nommées.
  //
  // La conciliation tient en une question, posée une seule fois : « l'écran
  // porte-t-il un identifiant que le socle ne sait pas nommer ? ». Non ⇒ on ne
  // charge rien, l'invariant tient. Oui ⇒ la seule alternative est d'afficher
  // « ✨ Passion » à la place d'un nom, et le référentiel vaut son poids.
  //
  // ⚠️ LA QUESTION SE POSE APRÈS L'HYDRATATION, PAS À `app-ready`. Les passions
  // d'un compte arrivent par `supaLoadUserState` (app-02), donc APRÈS le
  // chargement du script : posée trop tôt, la question porterait sur un état
  // vide et répondrait toujours « non ». On attend `window._etatCompteCharge`,
  // borné — hors ligne, le verdict ne vient jamais et on tranche sur ce qu'on a.
  //
  // ⚠️ CHARGER NE SUFFIT PAS, IL FAUT REPEINDRE. Les rails sont rendus bien
  // avant que le `fetch` aboutisse, et `renderProfileStrip` porte un cache
  // `_lastHtml` : sans invalidation, le rail garderait ses bulles génériques
  // pour toute la session, référentiel pourtant chargé. On invalide donc les
  // deux caches connus (`_lastHtml` du rail, `_feedDomSig` du fil) avant de
  // redemander le rendu.
  // ══════════════════════════════════════════════════════════════════════════
  function poserClasse() {
    try {
      document.documentElement.classList.toggle("passio-flat-passions", actif());
    } catch (e) { journal("classe", e); }
  }

  // ⚠️ `state` vaut `null` — pas `undefined` — jusqu'à `state = loadState()` :
  // on teste la VALEUR, sous `try` (piège ① de l'en-tête).
  function etatApp() {
    try { return (typeof state !== "undefined" && state) ? state : null; } catch (e) { return null; }
  }

  // Le socle embarqué sait-il nommer cet identifiant ? C'est exactement la
  // première question que se pose `passionById` (app-02) — on ne duplique pas
  // sa table, on appelle la sienne.
  // L'ensemble des identifiants que le socle sait nommer, construit UNE fois par
  // question posée. `allPassions()` alloue `[...PASSIONS, ...custom]` à chaque
  // appel : l'interroger par identifiant coûtait une allocation PAR publication.
  function socleConnu() {
    var vus = Object.create(null);
    try {
      if (typeof allPassions === "function") {
        var l = allPassions();
        if (Array.isArray(l)) l.forEach(function (p) { if (p && p.id) vus[p.id] = 1; });
      }
    } catch (e) {}
    // Les passions précises du contenu d'exemple sont nommées par app-01
    // (`PASSIONS_EXEMPLES`, lue par `passionById`) : elles ne doivent pas, à
    // elles seules, déclencher le chargement du référentiel à chaque démarrage.
    try {
      if (typeof PASSIONS_EXEMPLES !== "undefined" && PASSIONS_EXEMPLES) {
        Object.keys(PASSIONS_EXEMPLES).forEach(function (id) { vus[id] = 1; });
      }
    } catch (e) {}
    return vus;
  }

  // Les identifiants que l'application VA rendre : ceux du fil et ceux des
  // profils-passion, archivés compris (le rail du Profil les montre).
  // ⚠️ « CE QUI EST À L'ÉCRAN » N'EST PAS « CE QUI EST À MOI » (revue du
  // 2026-09-02). La première version ne regardait que MES passions — sélection du
  // fil et profils. Or une carte du fil nomme la passion de SON AUTEUR : suivre
  // quelqu'un qui publie dans une passion du référentiel suffisait à voir
  // « ✨ Passion » sur sa carte, sans que rien ne déclenche jamais le
  // chargement. On regarde donc aussi les publications que le fil va rendre.
  //
  // ⚠️ ET SYMÉTRIQUEMENT, ON EXCLUT LES PASSIONS ARCHIVÉES : rangées par le lot
  // UI-8, elles ne sont peintes par aucune surface par défaut. Les compter
  // faisait télécharger 568 Ko à chaque démarrage pour un nom que personne ne lit.
  //
  // ⚠️ NE JAMAIS BORNER PAR LE HAUT D'UNE LISTE TRIÉE PAR DATE. La première
  // rédaction s'arrêtait aux 40 publications les plus récentes — et ne voyait
  // donc JAMAIS une publication réseau (constat bloquant du 2026-09-02) :
  // `buildSeed()` fabrique 265 publications horodatées à la CONSTRUCTION du seed,
  // si bien que sur un appareil dont le seed vient d'être bâti — première
  // installation, ou le démarrage qui suit la purge d'`adopterCompteConnecte`,
  // c'est-à-dire le parcours même de ce lot — les 40 plus récentes sont toutes
  // des publications de seed. Le correctif « la passion d'autrui s'affiche
  // nommée » ne s'appliquait donc à personne, et son test restait vert parce
  // qu'il vidait `state.seed.posts`.
  //
  // On parcourt désormais TOUT, sans borne : le test est une simple appartenance
  // à un ensemble de 19 entrées, construit UNE fois (et non par `allPassions()`
  // à chaque identifiant, ce qui allouait un tableau par publication).
  function idsAAfficher() {
    var s = etatApp();
    if (!s) return [];
    var ids = [];
    try {
      if (Array.isArray(s.selectedFeedPassions)) ids = ids.concat(s.selectedFeedPassions);
    } catch (e) {}
    try {
      var profils = (s.user && Array.isArray(s.user.profiles)) ? s.user.profiles : [];
      profils.forEach(function (pr) {
        if (pr && pr.passion && !pr.archived) ids.push(pr.passion);
      });
    } catch (e) {}
    try {
      if (typeof allFeedPosts === "function") {
        var posts = allFeedPosts() || [];
        for (var i = 0; i < posts.length; i++) {
          if (posts[i] && posts[i].passion) ids.push(posts[i].passion);
        }
      }
    } catch (e) {}
    return ids;
  }

  function ilManqueUnNom() {
    var ids = idsAAfficher();
    if (!ids.length) return false;
    var socle = socleConnu();
    for (var i = 0; i < ids.length; i++) {
      if (typeof ids[i] === "string" && ids[i] && !socle[ids[i]]) return true;
    }
    return false;
  }

  // ══════════════════════════════════════════════════════════════════════════
  // NOMMER CE QUE LE RÉFÉRENTIEL EMBARQUÉ NE CONNAÎT PAS
  // ──────────────────────────────────────────────────────────────────────────
  // ⚠️ `data/passions-v1.json` EST UN MIROIR GÉNÉRÉ AU BUILD : une passion
  // créée depuis l'application n'y est pas, et n'y sera jamais avant le
  // prochain déploiement. Le registre `_creees` ne vaut que pour la session qui
  // l'a créée — au rechargement, et pour TOUS LES AUTRES COMPTES, la bulle
  // retombait sur « ✨ Passion » alors que la passion est parfaitement
  // publiable. Le référentiel chargé ne suffit donc pas : il faut demander les
  // identifiants qui restent sans nom.
  //
  // Une seule requête, plafonnée, et chaque identifiant n'est demandé QU'UNE
  // FOIS par session (y compris s'il n'a pas de réponse : un identifiant mort
  // ne doit pas relancer une requête à chaque tour de chaîne).
  var _idsDemandes = Object.create(null);

  function resoudreNomsManquants(ids) {
    if (!pret() || !serveurUtilisable()) return;
    var manquants = [];
    (ids || idsAAfficher()).forEach(function (id) {
      if (manquants.length >= 50 || typeof id !== "string" || !id || parId(id) || _idsDemandes[id]) return;
      _idsDemandes[id] = 1;
      manquants.push(id);
    });
    if (!manquants.length) return;
    try {
      supa.from("passions").select("id,label,emoji,color").in("id", manquants)
        .then(function (r) {
          if (r && r.error) { journal("noms_serveur", r.error.message || r.error); return; }
          var lignes = (r && r.data) || [];
          if (!lignes.length) return;
          lignes.forEach(function (l) { try { injecterPassion(l); } catch (e) { journal("injecter", e); } });
          // Charger ne suffit pas : il faut INVALIDER les caches et repeindre.
          _essaisRepeint = 0;
          repeindreLesRails();
        })
        .catch(function (e) { journal("noms_serveur_catch", e); });
    } catch (e) { journal("noms_serveur_sync", e); }
  }

  // Une passion lue en base par un appelant — le lien partagé d'une passion
  // (app-06, `_lienPartageChercherPassion`, 2026-12-12) : nommée pour la
  // session, exactement comme celles de `resoudreNomsManquants`. ACTIVE
  // seulement : une passion retirée par la modération ne revient pas par un
  // lien. C'est de l'AFFICHAGE (`estPassionCanonique` reste seule juge de ce
  // qui est publiable).
  function retenirLue(ligne) {
    if (!ligne || typeof ligne !== "object") return null;
    if (typeof ligne.id !== "string" || !/^[A-Za-z0-9_-]{1,100}$/.test(ligne.id)) return null;
    if (typeof ligne.label !== "string" || !ligne.label.trim()) return null;
    if (ligne.status != null && ligne.status !== "active") return null;
    var connue = parId(ligne.id);
    if (connue) return connue;
    try { return injecterPassion(ligne); } catch (e) { journal("retenir", e); return null; }
  }

  var ESSAIS_REPEINT = 15;          // 15 × 400 ms = 6 s
  var _essaisRepeint = 0;

  function repeindreLesRails() {
    if (!etatApp()) {
      if (_essaisRepeint++ < ESSAIS_REPEINT) setTimeout(repeindreLesRails, 400);
      return;
    }
    // ⚠️ TROIS CACHES, PAS UN. Chaque surface a son propre garde de non-régression,
    // et en oublier un laisse ses bulles génériques pour toute la session, avec un
    // référentiel pourtant chargé :
    //   • `#profileStrip._lastHtml`      — le rail du Fil (app-06) ;
    //   • `window._feedDomSig`           — le guard no-op de `renderFeed` ;
    //   • `#v9ProfilePassions[data-v9-sig]` — le rail du Profil (app-06:1705),
    //     dont la signature est calculée sur les IDENTIFIANTS et ignore donc
    //     complètement les libellés : sans cette ligne, `renderProfilePassionRail`
    //     sortait en `return` anticipé et gardait ses « ✨ Passion » (constat
    //     majeur de la revue du 2026-09-02).
    try {
      var rail = document.getElementById("profileStrip");
      if (rail) rail._lastHtml = null;
    } catch (e) {}
    try {
      var rail9 = document.getElementById("v9ProfilePassions");
      if (rail9) rail9.removeAttribute("data-v9-sig");
    } catch (e) {}
    try { window._feedDomSig = null; } catch (e) {}
    try { if (typeof renderProfileStrip === "function") renderProfileStrip(); } catch (e) { journal("repeint_fil", e); }
    try { if (typeof renderProfilePassionRail === "function") renderProfilePassionRail(); } catch (e) { journal("repeint_profil", e); }
    try { if (typeof renderFeed === "function") renderFeed(); } catch (e) { journal("repeint_feed", e); }
  }

  var ESSAIS_VERDICT = 20;          // 20 × 500 ms = 10 s
  var _essaisVerdict = 0;
  var _chargementLance = false;
  var _chaineArmee = false;

  // ⚠️ « RIEN NE MANQUE » N'EST PAS UNE RÉPONSE DÉFINITIVE (revue du 2026-09-02).
  // La première version figeait le verdict au premier passage. Or l'ordre réel de
  // `boot()` le rend prématuré : sur un appareil neuf, réinstallé, ou qui vient
  // d'être purgé par `adopterCompteConnecte` — donc précisément le parcours de ce
  // lot — `supaLoadUserState` sort par sa branche « pas de ligne » et son
  // `finally` pose `_etatCompteCharge` ALORS QUE `state.user.profiles` est encore
  // vide ; `boot()` ne reconstruit les profils qu'APRÈS. La question était donc
  // posée sur un compte sans passions, répondait « rien ne manque », et se figeait
  // pour la session : les bulles restaient génériques jusqu'au rechargement.
  //
  // Seule la décision de CHARGER est définitive (`_chargementLance`) ; un « rien
  // ne manque » est réexaminé, à cadence décroissante et borné. Le coût est nul
  // quand il n'y a rien à charger : on ne fait que relire deux tableaux.
  var RELECTURES = [800, 1600, 3000, 6000];
  var _relecture = 0;

  // ⚠️ `_chaineArmee` N'EST RELÂCHÉ QUE PAR LA CHAÎNE ELLE-MÊME. La première
  // rédaction le remettait à faux en TÊTE de cette fonction — donc aussi quand
  // `amorcer()` l'appelait directement, alors qu'un `setTimeout` était encore en
  // vol. Le verrou ne verrouillait rien : deux chaînes partaient, partageaient
  // `_essaisVerdict` et `_relecture`, et le budget d'attente annoncé valait la
  // moitié. Le cas est le plus courant qui soit — visiteur revenant, jeton de
  // gate déjà posé, `passio:app-ready` part avant que le timer de
  // `DOMContentLoaded` n'ait tiré (constats mineurs de la revue du 2026-09-02).
  function evaluerBesoinDeNoms(parLaChaine) {
    if (parLaChaine) _chaineArmee = false;
    if (!actif()) return;
    // Référentiel déjà là : ce qui reste sans nom ne peut venir que du serveur
    // (une passion créée depuis l'application, ici ou par quelqu'un d'autre).
    if (pret()) { resoudreNomsManquants(); return; }
    if (_chargementLance) return;
    var s = etatApp();
    // On attend l'application ET le verdict d'hydratation. L'attente est bornée
    // des deux côtés : son épuisement fait trancher sur ce qu'on a, jamais
    // renoncer en silence.
    if ((!s || window._etatCompteCharge !== true) && _essaisVerdict < ESSAIS_VERDICT) {
      _essaisVerdict++;
      planifier(500);
      return;
    }
    if (!s) return;               // l'application n'est jamais venue : rien à nommer
    if (!ilManqueUnNom()) {
      // Rien à nommer POUR L'INSTANT — on repassera, sans insister.
      if (_relecture < RELECTURES.length) planifier(RELECTURES[_relecture++]);
      return;
    }
    _chargementLance = true;
    try {
      charger().then(function () { _essaisRepeint = 0; repeindreLesRails(); resoudreNomsManquants(); })
               .catch(function (e) { journal("noms_manquants", e); });
    } catch (e) { journal("noms_manquants_sync", e); }
  }

  // ⚠️ UNE SEULE CHAÎNE EN VOL. En production, `passions-flat.js` est inliné et
  // s'exécute pendant l'analyse du document : le listener `DOMContentLoaded` ET
  // celui de `passio:app-ready` appellent tous deux `amorcer()`. Sans ce verrou,
  // deux chaînes de `setTimeout` partageaient le même compteur et le budget de
  // 10 s n'en valait plus que 5.
  function planifier(delai) {
    if (_chaineArmee) return;
    _chaineArmee = true;
    setTimeout(function () { evaluerBesoinDeNoms(true); }, delai);
  }

  // ⚠️ `amorcer()` N'ENTRE JAMAIS DANS L'ÉVALUATION DIRECTEMENT : il passe par la
  // chaîne, qui sait dire non. Il est enregistré DEUX fois (`DOMContentLoaded` et
  // `passio:app-ready`) et l'appel direct était précisément ce qui dédoublait les
  // chaînes. `_essaisVerdict` repart à zéro seulement si aucune chaîne ne court —
  // sinon on écraserait le budget d'une attente déjà entamée.
  function amorcer() {
    poserClasse();
    if (!_chaineArmee) _essaisVerdict = 0;
    planifier(0);
  }

  function couper() {
    try { window.PASSIO_FLAT_PASSIONS = false; } catch (e) {}
    poserClasse();
  }

  poserClasse();
  try {
    window.addEventListener("passio:app-ready", amorcer);
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", amorcer, { once: true });
    } else {
      amorcer();
    }
  } catch (e) { journal("amorce", e); }

  window.PassioPassions = {
    actif: actif,
    couper: couper,
    charger: charger,
    pret: pret,
    norme: norme,
    chercher: chercher,
    chercherAsync: chercherAsync,
    chercherServeur: chercherServeur,
    suggestions: suggestions,
    parId: parId,
    existe: existe,
    taille: taille,
    horsLigne: horsLigne,
    liees: liees,
    recentes: recentes,
    noterUtilisation: noterUtilisation,
    demandes: demandes,
    analyserDemande: analyserDemande,
    deposerDemande: deposerDemande,
    creerPassion: creerPassion,
    creationDisponible: creationDisponible,
    resoudreNomsManquants: resoudreNomsManquants,
    retenirLue: retenirLue,
    // Exposé pour les tests et le diagnostic — jamais pour un chemin de rendu.
    _etat: function () {
      return {
        actif: actif(), pret: pret(), horsLigne: !!(DONNEES && DONNEES.horsLigne),
        echecChargement: echecChargement, serveurIndisponible: serveurIndisponible,
        creationIndisponible: creationIndisponible, creationDisponible: creationDisponible(),
        taille: DONNEES ? DONNEES.liste.length : 0,
      };
    },
  };
})();
