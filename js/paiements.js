// ═══════════════════════════════════════════════════════════════════════════
// PASSIO — PAIEMENTS : LA PLACE D'UNE ACTIVITÉ PAYANTE, PAR STRIPE (2026-12-21)
// ───────────────────────────────────────────────────────────────────────────
// Décisions de Benjamin (21/12/2026) : seul paiement de l'app = la place d'une
// activité ; le participant paie l'ORGANISATEUR (sur son compte Stripe), PASSIO
// prélève 10 % ; les frais bancaires de Stripe restent à l'organisateur ;
// remboursement par le participant jusqu'à 24 h avant, toujours si l'activité
// est annulée. Paiement DIRECT en euros, aucune monnaie interne (ADR-009).
//
// Tout se décide au SERVEUR (fonction Edge `paiements`) : le prix est relu en
// base, la commission calculée là-bas, « payé » n'est écrit que sur un
// événement signé par Stripe. Ce module n'envoie JAMAIS de montant — seulement
// « cette activité », et il affiche ce que le serveur répond.
//
// ⚠️ RIEN N'EST RÉÉCRIT DANS LA FICHE NI DANS LE MOTEUR DE PARTICIPATION. Comme
// `pages-pro.js`, ce module DÉCORE après coup ce que l'app vient de rendre :
//   · la fiche d'une activité payante (`#eventDetailPage`) reçoit un bloc
//     « Payer ma place » / « Place payée » dans sa carte d'informations ;
//   · la feuille « Gérer l'activité » reçoit un bouton « Paiements » ;
//   · le formulaire de création reçoit une ligne sous le prix.
// Le seul appel venu du moteur : `PassioPaiements.apresAnnulation(id)` quand
// l'organisation annule (app-07, `toggleCancelEvent`) — tout le monde est remboursé.
//
// TANT QUE STRIPE N'EST PAS BRANCHÉ (pas de clé au serveur, fonction ou
// migration absentes), `etat` répond inactif ou échoue : ce module n'affiche
// RIEN et l'app est exactement celle d'avant.
//
// Coupures, prioritaires sur tout :
//   window.PASSIO_PAIEMENTS === false
//   localStorage.passio_paiements === "0"
//   window.PASSIO_IOS (application iPhone) — n'éteint que l'AFFICHAGE, voir `affichable()`
// ═══════════════════════════════════════════════════════════════════════════
(function () {
  "use strict";

  var ETAT_FRAIS_MS = 30 * 1000;          // l'état d'une activité est relu au plus toutes les 30 s
  var INACTIF_MS = 5 * 60 * 1000;         // « paiements inactifs » : on ne redemande pas avant 5 minutes
  var ATTENTE_WEBHOOK = [1500, 2500, 4000, 6000, 9000];   // au retour de Stripe, la confirmation suit de peu
  var ORIGINES_STRIPE = /^https:\/\/(checkout|connect|dashboard|accounts)\.stripe\.com\//;
  var ID_RE = /^[A-Za-z0-9_.:-]{1,80}$/;
  var MARQUE = "data-paiement";

  var etats = Object.create(null);        // eventId → { lu, proprietaire, etat }
  var enVol = Object.create(null);        // eventId → promesse
  var service = { lu: 0, proprietaire: null, etat: null };   // { actif, compte: { existe, pret } }
  var serviceEnVol = null;
  var minuteur = null;

  function actif() {
    try { if (window.PASSIO_PAIEMENTS === false) return false; } catch (e) {}
    try { if (localStorage.getItem("passio_paiements") === "0") return false; } catch (e) {}
    return true;
  }
  // Application iPhone : rien des paiements ne S'AFFICHE tant que PASSIO n'encaisse pas (Benjamin,
  // 21/12/2026). ⚠️ L'affichage SEUL : annuler ou supprimer une activité depuis l'iPhone doit
  // toujours rembourser les places payées ailleurs (`apresAnnulation` passe par `pret`, pas par ici).
  // Les premières versions de l'app ne se nomment que dans l'agent (« PassioIOS/1 »).
  // À RETIRER au passage en société, AVEC la fiche App Store et la note aux examinateurs.
  function affichable() {
    try { if (window.PASSIO_IOS || /PassioIOS\//.test(navigator.userAgent)) return false; } catch (e) {}
    return actif();
  }
  // La fonction n'est pas (encore) déployée : 404. On ne la redemande pas avant douze heures
  // sur cet appareil — un client en avance sur le serveur ne fait pas de bruit.
  var CLE_ABSENTE = "passio_paiements_absente";
  function absente() {
    try { return Number(localStorage.getItem(CLE_ABSENTE)) > Date.now(); } catch (e) { return false; }
  }
  function noterAbsente() {
    try { localStorage.setItem(CLE_ABSENTE, String(Date.now() + 12 * 3600 * 1000)); } catch (e) {}
  }
  function pret() {
    return !!(actif() && !absente() && window._supaReal && typeof supa !== "undefined" && supa && supa.functions
      && typeof supa.functions.invoke === "function" && typeof _compteAuthReel === "function" && _compteAuthReel());
  }
  function moi() { try { return (typeof MY_UID === "string" && MY_UID) ? MY_UID : null; } catch (e) { return null; } }
  function fail(etape, e) {
    try { if (typeof diagLog === "function") diagLog("paiements " + etape, e && (e.message || e)); } catch (x) {}
  }
  function dire(message, type) { try { if (typeof toast === "function") toast(message, type || "info"); } catch (e) {} }
  // `fmtEventPrice` (app-02) est la SEULE fonction qui écrit un prix à l'écran.
  function euros(centimes) {
    try { return fmtEventPrice(Number(centimes) / 100); } catch (e) { return ""; }
  }
  function activite(id) {
    try {
      return (typeof _findCanonicalEvent === "function" && _findCanonicalEvent(id))
        || (typeof allEvents === "function" && allEvents().find(function (e) { return e.id === id; })) || null;
    } catch (e) { return null; }
  }
  // Une activité RÉELLE et payante. Celle de l'organisateur vit dans `state.userEvents`
  // sans `fromSupabase` : c'est le droit de la gérer qui la désigne. Un exemple n'est ni l'un ni l'autre.
  function payante(ev) {
    if (!ev || ev._nonPubliee || !(Number(ev.price) > 0)) return false;
    if (ev.fromSupabase) return true;
    try { return typeof _canManageEvent === "function" && !!_canManageEvent(ev); } catch (e) { return false; }
  }

  // ── Le serveur ───────────────────────────────────────────────────────────
  // Rend { ok, data } ou { ok: false, code } — `code` est le motif FERMÉ du serveur
  // (`delai_depasse`, `deja_paye`…), « reseau » si rien n'est revenu. `attente` : les secondes
  // que le serveur demande de laisser passer (`plafond`) ; `jusqua` : la date qu'il oppose (`recours_ouvert`).
  function appeler(corps) {
    if (!pret()) return Promise.resolve({ ok: false, code: "indisponible" });
    var p;
    try { p = Promise.resolve(supa.functions.invoke("paiements", { body: corps })); } catch (e) { p = Promise.resolve({ error: e }); }
    return p.then(function (r) {
      if (r && !r.error && r.data && typeof r.data === "object") return { ok: true, data: r.data };
      var ctx = r && r.error && r.error.context;
      if (ctx && typeof ctx.json === "function") {
        if (ctx.status === 404) noterAbsente();
        return Promise.resolve().then(function () { return ctx.json(); }).then(function (j) {
          return { ok: false, code: (j && typeof j.error === "string") ? j.error : "refus", status: ctx.status, attente: Number(j && j.retry_after_s) || 0, jusqua: j && j.jusqua };
        }, function () { return { ok: false, code: "refus", status: ctx.status }; });
      }
      return { ok: false, code: "reseau" };
    }, function () { return { ok: false, code: "reseau" }; });
  }

  // Les paiements sont-ils allumés, et ai-je un compte d'organisateur ?
  function lireService(force) {
    var uid = moi();
    if (!pret() || !uid) return Promise.resolve(null);
    var age = Date.now() - service.lu;
    if (!force && service.proprietaire === uid && service.etat && age < (service.etat.actif ? ETAT_FRAIS_MS : INACTIF_MS)) return Promise.resolve(service.etat);
    if (serviceEnVol) return serviceEnVol;
    serviceEnVol = appeler({ action: "etat" }).then(function (r) {
      serviceEnVol = null;
      if (moi() !== uid) return null;
      // Fonction absente, migration absente, panne : « inactif », redemandé plus tard — jamais une erreur à l'écran.
      service = { lu: Date.now(), proprietaire: uid, etat: r.ok ? r.data : { actif: false, compte: { existe: false, pret: false } } };
      return service.etat;
    });
    return serviceEnVol;
  }

  function lireEtat(id, force) {
    var uid = moi();
    if (!pret() || !uid || !ID_RE.test(String(id))) return Promise.resolve(null);
    var c = etats[id];
    if (!force && c && c.proprietaire === uid && Date.now() - c.lu < ETAT_FRAIS_MS) return Promise.resolve(c.etat);
    if (service.proprietaire === uid && service.etat && !service.etat.actif && Date.now() - service.lu < INACTIF_MS) return Promise.resolve(null);
    if (enVol[id]) return enVol[id];
    enVol[id] = appeler({ action: "etat", eventId: id }).then(function (r) {
      delete enVol[id];
      if (moi() !== uid) return null;
      if (!r.ok) {
        // Une lecture qui échoue éteint l'affichage pour cinq minutes : aucune relance en boucle.
        service = { lu: Date.now(), proprietaire: uid, etat: { actif: false, compte: { existe: false, pret: false } } };
        return null;
      }
      // Paiements éteints au serveur : inutile de le redemander activité par activité.
      if (r.data.actif === false) service = { lu: Date.now(), proprietaire: uid, etat: { actif: false, compte: { existe: false, pret: false } } };
      etats[id] = { lu: Date.now(), proprietaire: uid, etat: r.data };
      return r.data;
    });
    return enVol[id];
  }
  function oublier(id) { delete etats[id]; }

  var MESSAGES = {
    participation_requise: "Tu pourras payer dès que l'organisation aura validé ta participation",
    deja_paye: "Ta place est déjà payée",
    confirmation_en_cours: "Un paiement est en cours de confirmation — patiente une minute",
    activite_fermee: "Cette activité n'accepte plus de paiement",
    organisateur_sans_compte: "L'organisation n'encaisse pas encore dans l'app",
    delai_depasse: "Le délai est passé : seul l'organisateur peut te rembourser",
    remboursement_echoue: "Ce remboursement n'a pas abouti — vois avec l'organisateur",
    aucune_place_payee: "Aucune place payée à rembourser",
    paiements_inactifs: "Les paiements ne sont pas encore ouverts",
    plafond: "Trop de tentatives — réessaie dans un instant",
    prix_change: "Le prix vient de changer — relis-le avant de payer",
  };
  function motif(r, defaut) {
    // Le plafond d'une heure : « dans un instant » ferait réessayer pour rien.
    if (r && r.code === "plafond" && r.attente > 90) return "Trop de tentatives — réessaie dans " + Math.ceil(r.attente / 60) + " minutes";
    if (r && r.code === "recours_ouvert") return "Tu viens de changer la date : ceux qui ont payé peuvent se faire rembourser jusqu'au " + quand(r.jusqua) + ". Tu pourras la supprimer ensuite";
    return MESSAGES[r && r.code] || defaut;
  }
  // « samedi 27 décembre à 14:00 », à l'heure de l'appareil.
  function quand(iso) {
    try { return new Date(iso).toLocaleString("fr-FR", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }); } catch (e) { return ""; }
  }
  function direRefus(r, defaut) {
    dire("⚠️ " + motif(r, defaut || "Paiement indisponible — réessaie"), "warning");
  }

  // On ne quitte l'app que vers Stripe : l'adresse vient du serveur, elle est vérifiée quand même.
  function partirVers(url) {
    if (typeof url !== "string" || !ORIGINES_STRIPE.test(url)) { fail("adresse refusée"); return false; }
    try { window.location.assign(url); return true; } catch (e) { fail("navigation", e); return false; }
  }

  // ── Gestes ───────────────────────────────────────────────────────────────
  function occuper(bouton, texte) {
    if (!bouton) return function () {};
    var avant = bouton.textContent;
    bouton.disabled = true;
    bouton.textContent = texte;
    return function () { bouton.disabled = false; bouton.textContent = avant; };
  }

  function payer(id, bouton) {
    var liberer = occuper(bouton, "Ouverture du paiement…");
    return appeler({ action: "payer", eventId: id }).then(function (r) {
      if (r.ok && partirVers(r.data.url)) return;   // la page s'en va : le bouton reste occupé
      liberer();
      oublier(id);
      direRefus(r);
      decorer();
    });
  }

  function rembourser(id, bouton) {
    var demander = (typeof confirmerAction === "function")
      ? confirmerAction({ titre: "Annuler ta place ?", texte: "Tu es remboursé en entier, et ta place est rendue.", libelle: "Annuler ma place", annuler: "Garder ma place" })
      : Promise.resolve(true);
    return Promise.resolve(demander).then(function (oui) {
      if (!oui) return;
      var liberer = occuper(bouton, "Remboursement…");
      return appeler({ action: "rembourser", eventId: id }).then(function (r) {
        liberer();
        oublier(id);
        if (!r.ok) { direRefus(r, "Remboursement non enregistré — réessaie"); decorer(); return; }
        dire(r.data.attend ? "Remboursement demandé — il partira dès que le compte Stripe de l'organisateur le permettra" : "Place remboursée — le virement arrive sous 5 à 10 jours");
        // La place est rendue APRÈS le remboursement, jamais avant : un retrait sans remboursement serait une perte.
        try { if (typeof setEventRsvp === "function" && typeof myRsvp === "function" && myRsvp(id)) setEventRsvp(id, null); } catch (e) { fail("retrait", e); }
        decorer();
      });
    });
  }

  function activerCompte(bouton) {
    var liberer = occuper(bouton, "Ouverture de Stripe…");
    return appeler({ action: "compte_lien" }).then(function (r) {
      if (r.ok && partirVers(r.data.url)) return;
      liberer();
      direRefus(r, "Stripe indisponible — réessaie");
    });
  }

  // L'organisation vient d'annuler (ou va supprimer) : chaque place payée est remboursée.
  // Rejouable. Rend `{ bloque }` : vrai quand un remboursement n'a pas abouti — la
  // suppression d'une activité attend alors (app-07, `deleteEventConfirm`).
  function apresAnnulation(id) {
    var ev = activite(id);
    if (!pret() || !payante(ev)) return Promise.resolve({ bloque: false });
    var tours = 0, attendent = 0;
    function lot() {
      return appeler({ action: "rembourser_tous", eventId: id }).then(function (r) {
        oublier(id);
        if (!r.ok) {
          // Paiements jamais allumés, fonction absente : aucune place n'a pu être payée.
          if (r.code === "paiements_inactifs" || r.code === "indisponible" || r.status === 404) return { bloque: false };
          direRefus(r, "Remboursements non lancés — ouvre « Paiements » dans Gérer l'activité");
          return { bloque: true };
        }
        attendent += Number(r.data.attendent) || 0;
        if (r.data.reste && r.data.echecs === 0 && ++tours < 20) return lot();
        if (r.data.echecs) {
          dire("⚠️ " + r.data.echecs + " remboursement" + (r.data.echecs > 1 ? "s n'ont" : " n'a") + " pas abouti — ouvre « Paiements » dans Gérer l'activité", "warning");
          return { bloque: true };
        }
        if (r.data.rembourses || tours) dire(attendent ? "Remboursements demandés — ils partiront dès que ton solde Stripe les couvrira" : "Les places payées sont remboursées");
        return { bloque: false };
      });
    }
    return lot();
  }

  // Ce que la confirmation d'une annulation ou d'une suppression ajoute : l'argent part avec. Rien pour une sortie
  // qu'on supprime après coup — elle a eu lieu, ses places restent payées.
  function avertissement(id, suppression) {
    var ev = activite(id);
    if (!affichable() || !payante(ev) || !(service.etat && service.etat.actif)) return "";
    if (suppression && Number(ev.date) <= Date.now() && ev.status !== "cancelled") return "";
    return " Les places déjà payées seront remboursées.";
  }

  // ── Décoration ───────────────────────────────────────────────────────────
  function noeud(tag, classe, texte) {
    var n = document.createElement(tag);
    if (classe) n.className = classe;
    if (texte !== undefined && texte !== null) n.textContent = texte;
    return n;
  }
  function bouton(texte, classe, geste) {
    var b = noeud("button", classe, texte);
    b.type = "button";
    b.addEventListener("click", function (e) { e.preventDefault(); e.stopPropagation(); geste(b); });
    return b;
  }
  function bloc(genre) {
    var b = noeud("div", "paiement-bloc");
    b.setAttribute(MARQUE, genre);
    b.style.cssText = "margin-top:10px;padding-top:10px;border-top:1px solid var(--border);display:flex;flex-direction:column;gap:8px;";
    return b;
  }
  function note(texte) {
    var n = noeud("div", "paiement-note", texte);
    n.style.cssText = "font-size:12px;color:var(--muted);line-height:1.45;";
    return n;
  }
  function titre(texte) {
    var n = noeud("div", "paiement-titre", texte);
    n.style.cssText = "font-size:14px;font-weight:700;";
    return n;
  }

  function nonAbouti() {
    var b = bloc("non-abouti");
    b.appendChild(titre("Remboursement non abouti"));
    b.appendChild(note("L'argent est chez l'organisateur. Vois avec lui comment te le rendre."));
    return b;
  }

  // Ce que la fiche montre, selon l'état rendu par le serveur. `null` = rien.
  function blocFiche(id, e) {
    if (!e || !e.actif) return null;
    var b;
    if (e.organise) {
      if (!e.repartition) return null;
      b = bloc("organisation");
      if (e.comptePret) {
        b.appendChild(titre("Paiement en ligne actif"));
        b.appendChild(note("Tu reçois " + euros(e.repartition.organisateur) + " par place (" + euros(e.repartition.prix) + " moins 10 % pour PASSIO : " + euros(e.repartition.commission) + "), avant les frais bancaires de Stripe."));
        b.appendChild(bouton("Voir les paiements", "btn secondary block", function () { ouvrirRecettes(id); }));
      } else {
        b.appendChild(titre("Encaisse les places dans l'app"));
        b.appendChild(note("Active les paiements : les participants paient par carte, l'argent arrive sur ton compte bancaire. PASSIO prélève 10 %."));
        b.appendChild(bouton("Activer les paiements", "btn primary block", function (x) { activerCompte(x); }));
      }
      return b;
    }
    if (e.maPlace === "paye") {
      // La base a noté qu'on te doit cet argent (activité annulée, participation retirée, départ à temps) :
      // rien à demander, la surveillance le rend dans les minutes qui suivent.
      if (e.aRendreDepuis) {
        b = bloc("a-rendre");
        b.appendChild(titre("Remboursement en cours"));
        b.appendChild(note(Date.now() - Date.parse(e.aRendreDepuis) > 3600 * 1000
          ? "Il n'est pas encore passé. Il est retenté automatiquement : tu n'as rien à faire."
          : "Ta place t'est remboursée en entier, sans rien faire. Compte 5 à 10 jours pour voir l'argent sur ton compte."));
        return b;
      }
      if (e.nonAbouti) return nonAbouti();
      b = bloc("payee");
      b.appendChild(titre("✓ Place payée"));
      if (e.remboursable) {
        b.appendChild(note((e.deplacee ? "L'organisateur a changé la date. " : "") + "Remboursable en entier" + (e.jusqua ? " jusqu'au " + quand(e.jusqua) : "") + "."));
        b.appendChild(bouton("Annuler et être remboursé", "btn ghost block", function (x) { rembourser(id, x); }));
      } else {
        b.appendChild(note("Le délai est passé : seul l'organisateur peut te rembourser."));
      }
      return b;
    }
    // Remboursée (par l'organisation, ou d'office quand l'activité est annulée) : la fiche le dit. Une place
    // payée qui disparaît sans un mot, c'est un argent qu'on croit perdu.
    if (e.rembourseLe && !e.maPlace) {
      if (e.remboursement === "echoue") return nonAbouti();
      b = bloc("remboursee");
      b.appendChild(titre(e.remboursement === "attend" ? "Remboursement demandé" : "✓ Place remboursée"));
      b.appendChild(note(e.remboursement === "attend" ? "L'argent partira dès que le compte Stripe de l'organisateur le permettra. On te préviendra."
        : e.remboursement === "autrement" ? "L'organisateur indique te l'avoir remboursée autrement que par carte. Si ce n'est pas le cas, écris-lui."
          : "Le virement arrive sous 5 à 10 jours sur la carte qui a payé."));
      if (e.peutPayer) b.appendChild(bouton("Payer de nouveau · " + euros(e.centimes), "btn ghost block", function (x) { payer(id, x); }));
      return b;
    }
    if (!e.payable) return null;
    b = bloc("a-payer");
    if (e.peutPayer) {
      b.appendChild(bouton("Payer ma place · " + euros(e.centimes), "btn primary block", function (x) { payer(id, x); }));
      b.appendChild(note("Paiement sécurisé par carte (Stripe). Remboursable en entier jusqu'à 24 h avant le début."));
    } else {
      b.appendChild(note("Paiement en ligne par carte, une fois ta participation validée par l'organisation."));
    }
    return b;
  }

  function decorerFiche() {
    var page = document.getElementById("eventDetailPage");
    var id = window._openEventDetailId;
    if (!page || page.style.display === "none" || !id) return;
    var carte = page.querySelector(".event-detail-info-card");
    if (!carte) return;
    var ev = activite(id);
    var pose = carte.querySelector("[" + MARQUE + "]");
    if (!payante(ev)) { if (pose) pose.remove(); return; }
    if (carte.getAttribute("data-paiement-ev") === id + "|" + (etats[id] ? etats[id].lu : 0) && (pose || etats[id])) return;
    lireEtat(id).then(function (e) {
      // La fiche a pu changer d'activité, ou être re-rendue, pendant la lecture.
      var p = document.getElementById("eventDetailPage");
      var c = p && p.querySelector(".event-detail-info-card");
      if (!c || window._openEventDetailId !== id) return;
      var ancien = c.querySelector("[" + MARQUE + "]");
      if (ancien) ancien.remove();
      c.setAttribute("data-paiement-ev", id + "|" + (etats[id] ? etats[id].lu : 0));
      var neuf = blocFiche(id, e);
      if (neuf) c.appendChild(neuf);
    });
  }

  // « Gérer l'activité » : un bouton « Paiements » dans les actions principales.
  function decorerGestion() {
    var repere = document.querySelector("[data-gerer-demandes]");
    if (!repere) return;
    var groupe = repere.parentNode && repere.parentNode.querySelector(".ev-gerer-groupe");
    if (!groupe || groupe.querySelector("[" + MARQUE + "]")) return;
    var id = repere.getAttribute("data-gerer-demandes");
    if (!payante(activite(id))) return;
    lireService().then(function (s) {
      if (!s || !s.actif || !groupe.isConnected || groupe.querySelector("[" + MARQUE + "]")) return;
      var b = bouton("Paiements", "btn secondary block", function () {
        try { if (typeof closeModal === "function") closeModal(); } catch (e) {}
        ouvrirRecettes(id);
      });
      b.setAttribute(MARQUE, "gestion");
      groupe.appendChild(b);
    });
  }

  // Formulaire de création : sous le prix, dire comment encaisser.
  function decorerCreation() {
    var champ = document.getElementById("evPrice");
    if (!champ) return;
    var grille = champ.closest("div[style*='grid']") || champ.parentNode;
    if (!grille || !grille.parentNode) return;
    var suivant = grille.nextElementSibling;
    if (suivant && suivant.hasAttribute && suivant.hasAttribute(MARQUE)) return;
    var b = noeud("div", "paiement-creation");
    b.setAttribute(MARQUE, "creation");
    b.hidden = true;
    grille.parentNode.insertBefore(b, grille.nextSibling);
    lireService().then(function (s) {
      if (!s || !s.actif || !b.isConnected) return;
      b.style.cssText = "margin:-2px 0 10px;display:flex;flex-direction:column;gap:6px;";
      if (s.compte && s.compte.pret) {
        b.appendChild(note("Activité payante : les participants paient leur place par carte dans l'app, à partir de 1 €. PASSIO prélève 10 % du prix ; les frais bancaires de Stripe restent à ta charge."));
      } else {
        b.appendChild(note("Pour encaisser les places dans l'app (carte bancaire, 10 % pour PASSIO), active les paiements. Sans cela, le prix reste indicatif."));
        b.appendChild(bouton("Activer les paiements", "btn secondary", function (x) { activerCompte(x); }));
      }
      b.hidden = false;
    });
  }

  function decorer() {
    if (!affichable() || !pret()) return;
    try { decorerFiche(); } catch (e) { fail("fiche", e); }
    try { decorerGestion(); } catch (e) { fail("gestion", e); }
    try { decorerCreation(); } catch (e) { fail("création", e); }
  }
  function programmer() {
    if (minuteur) return;
    minuteur = setTimeout(function () { minuteur = null; decorer(); }, 80);
  }

  // ── Les paiements d'une activité, pour l'organisation ────────────────────
  function ouvrirRecettes(id) {
    if (typeof openModal !== "function") return;
    openModal('<div class="modal-handle"></div><div class="modal-title">Paiements</div>'
      + '<div class="modal-subtitle" id="paiementRecettesTete">Lecture…</div>'
      + '<div id="paiementRecettesListe" style="margin-top:12px;display:flex;flex-direction:column;gap:8px;"></div>'
      + '<div id="paiementRecettesPied" style="margin-top:14px;display:flex;flex-direction:column;gap:8px;"></div>');
    appeler({ action: "recettes", eventId: id }).then(function (r) {
      var tete = document.getElementById("paiementRecettesTete");
      var liste = document.getElementById("paiementRecettesListe");
      var pied = document.getElementById("paiementRecettesPied");
      if (!tete || !liste || !pied) return;
      if (!r.ok) { tete.textContent = motif(r, "Lecture impossible — réessaie"); return; }
      var d = r.data, places = Array.isArray(d.places) ? d.places : [];
      var payees = places.filter(function (p) { return p.statut === "paye"; });
      tete.textContent = payees.length
        ? payees.length + " place" + (payees.length > 1 ? "s payées" : " payée") + " · " + euros(d.total) + " encaissés, dont " + euros(d.commission) + " pour PASSIO"
        : "Aucune place payée pour l'instant";
      places.forEach(function (p) {
        var ligne = noeud("div", "paiement-ligne");
        ligne.style.cssText = "display:flex;align-items:center;justify-content:space-between;gap:10px;";
        var qui = noeud("div", null, p.nom || "Participant");
        qui.style.cssText = "font-size:14px;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;";
        ligne.appendChild(qui);
        // L'argent n'est pas encore parti, ou il est revenu : ce qu'il reste à faire se lit sous la ligne.
        var echoue = p.remboursement === "echoue";
        var suite = echoue ? "Remboursement non abouti : l'argent est sur ton compte Stripe. Rends-le à la personne autrement."
          : p.remboursement === "attend" ? "En attente : ton solde Stripe disponible ne couvre pas encore ce remboursement. Il partira avec tes prochains encaissements, ou dès que tu ajoutes de l'argent."
            : p.aRendre ? "Remboursement en cours : il part dès que ton compte Stripe le permet." : "";
        if (suite) {
          ligne.style.flexWrap = "wrap";
          var alerte = note(suite);
          alerte.style.cssText += "flex-basis:100%;order:3;";
          ligne.appendChild(alerte);
        }
        if (p.statut === "paye" || echoue) {
          var droite = noeud("div");
          droite.style.cssText = "display:flex;align-items:center;gap:8px;flex-shrink:0;";
          droite.appendChild(note(euros(p.centimes)));
          // Non abouti : le même remboursement échouerait encore. Reste à dire que c'est réglé — la personne en est prévenue.
          droite.appendChild(bouton(echoue ? "Je l'ai remboursé" : "Rembourser", "btn ghost", function (x) {
            var liberer = occuper(x, "…");
            appeler({ action: echoue ? "rembourse_autrement" : "rembourser_place", eventId: id, userId: p.userId }).then(function (v) {
              if (!v.ok) { liberer(); direRefus(v, "Remboursement non enregistré — réessaie"); return; }
              dire(echoue ? "C'est noté — la personne est prévenue" : v.data.attend ? "Remboursement demandé — il partira dès que ton solde Stripe le couvrira" : "Place remboursée");
              ouvrirRecettes(id);
            });
          }));
          ligne.appendChild(droite);
        } else {
          ligne.appendChild(note(p.remboursement === "autrement" ? "Remboursée autrement" : "Remboursée"));
        }
        liste.appendChild(ligne);
      });
      if (!d.comptePret) {
        pied.appendChild(note("Tes paiements ne sont pas encore activés : les participants ne peuvent pas payer dans l'app."));
        pied.appendChild(bouton("Activer les paiements", "btn primary block", function (x) { activerCompte(x); }));
      } else {
        pied.appendChild(note("L'argent arrive sur ton compte bancaire par Stripe, qui t'envoie aussi tes relevés. Un remboursement rend la place en entier, commission PASSIO comprise."));
        pied.appendChild(bouton("Ouvrir mon espace Stripe", "btn secondary block", function () { partirVers("https://dashboard.stripe.com/"); }));
      }
      pied.appendChild(bouton("Fermer", "btn ghost block", function () { try { closeModal(); } catch (e) {} }));
    });
  }

  // ── Retour de Stripe : `?paiement=ok|annule|compte[&ev=<id>]` ─────────────
  function lireRetour() {
    var q;
    try { q = new URLSearchParams(window.location.search); } catch (e) { return null; }
    var genre = q.get("paiement");
    if (genre !== "ok" && genre !== "annule" && genre !== "compte") return null;
    var ev = q.get("ev");
    // L'adresse est nettoyée tout de suite : un rechargement ne rejoue pas le message.
    try {
      q.delete("paiement"); q.delete("ev"); q.delete("reprise");
      var reste = q.toString();
      history.replaceState(history.state, "", window.location.pathname + (reste ? "?" + reste : "") + window.location.hash);
    } catch (e) {}
    return { genre: genre, ev: (ev && ID_RE.test(ev)) ? ev : null };
  }

  function traiterRetour(retour, essais) {
    if (!retour) return;
    // L'app démarre : la session et le moteur des activités arrivent en quelques secondes.
    if (!pret() || typeof openEventDetails !== "function") {
      if ((essais || 0) < 40) setTimeout(function () { traiterRetour(retour, (essais || 0) + 1); }, 500);
      return;
    }
    if (retour.genre === "compte") {
      appeler({ action: "compte" }).then(function (r) {
        service.lu = 0;
        if (r.ok && r.data.pret) dire("Paiements activés ✓ — tes activités payantes s'encaissent dans l'app");
        else if (r.ok && r.data.dossier) dire("Stripe vérifie ton dossier — les paiements s'activent dès sa validation");
        else dire("Ton inscription Stripe n'est pas terminée — reprends-la depuis une activité payante", "warning");
      });
      return;
    }
    var id = retour.ev;
    // La fiche est rouverte par le lien profond de l'app (`#irl-event-<id>`, posé par le serveur dans
    // l'adresse de retour), qui attend que l'activité soit chargée. Déjà connue ici : on l'ouvre sans attendre.
    if (id) { oublier(id); try { if (activite(id) && window._openEventDetailId !== id) openEventDetails(id); } catch (e) { fail("ouverture", e); } }
    if (retour.genre === "annule") { dire("Paiement annulé — ta place n'est pas payée", "warning"); return; }
    if (!id) { dire("Paiement reçu ✓"); return; }
    // Stripe prévient le serveur juste après le paiement : on relit jusqu'à voir « payé ».
    var tour = 0;
    (function relire() {
      lireEtat(id, true).then(function (e) {
        if (e && e.maPlace === "paye") { dire("Paiement reçu — ta place est payée ✓"); decorer(); return; }
        // Annulée, supprimée, ou participation retirée pendant qu'on payait : le serveur a rendu l'argent d'office.
        if (e && e.rembourseLe && !e.maPlace) { dire("Trop tard pour cette activité — ta place t'est remboursée en entier", "warning"); decorer(); return; }
        if (tour < ATTENTE_WEBHOOK.length) { setTimeout(relire, ATTENTE_WEBHOOK[tour++]); return; }
        dire("Paiement en cours de confirmation — ta place s'affichera payée dans un instant");
        decorer();
      });
    })();
  }

  function demarrer() {
    if (!affichable()) return;
    var retour = lireRetour();
    if (typeof MutationObserver === "function" && document.body) {
      new MutationObserver(function (mutations) {
        for (var i = 0; i < mutations.length; i++) {
          var cible = mutations[i].target;
          // Nos propres écritures ne relancent rien.
          if (cible && cible.closest && cible.closest("[" + MARQUE + "]")) continue;
          if (mutations[i].addedNodes && mutations[i].addedNodes.length) { programmer(); return; }
        }
      }).observe(document.body, { childList: true, subtree: true });
    }
    traiterRetour(retour, 0);
  }

  window.PassioPaiements = {
    actif: actif,
    etat: lireEtat,
    payer: payer,
    rembourser: rembourser,
    activerCompte: activerCompte,
    apresAnnulation: apresAnnulation,
    avertissement: avertissement,
    ouvrirRecettes: ouvrirRecettes,
    decorer: decorer,
    // Pour les bancs : repartir d'un cache vide.
    _oublierTout: function () { etats = Object.create(null); service = { lu: 0, proprietaire: null, etat: null }; },
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", demarrer);
  else demarrer();
})();
