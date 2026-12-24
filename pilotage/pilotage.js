// PASSIO Pilotage — LE centre de pilotage, dans le nuage, sans PC (2026-09-28).
// Refait le 2026-11-04 autour des deux besoins de Benjamin : suivre la croissance
// (le nombre d'utilisateurs, et sa marche) et régler n'importe quel problème d'un
// seul toucher. Un seul écran, sans barre d'onglets ; le reste (d'où viennent les
// gens, détail technique, réglages) est rangé derrière trois lignes, en bas.
// Données et gestes : Edge Function `pilotage` (Supabase), réservée au compte
// éditeur. Session : celle de PASSIO sur ce téléphone (même origine).
// Règles : nœuds + textContent uniquement, jamais innerHTML ; les seuls liens
// vers l'extérieur sont ceux de LIENS_SURS ; un geste n'est qu'une DEMANDE — la
// fonction décide (liste blanche, jeton, plafond). Aucune confirmation : le toucher
// arme le geste, qui part 5 s plus tard ; retoucher l'annule (`armer`).
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const cfg = window.PILOTAGE_SUPABASE || {};
  const sb = window.supabase && window.supabase.createClient(cfg.url, cfg.anon, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
  const FONCTION = cfg.url + "/functions/v1/pilotage";
  // Au-delà, les données affichées sont dites PÉRIMÉES : une lecture a échoué
  // et l'écran montrerait sinon un vieux vert comme s'il était d'aujourd'hui.
  const PERIME_MS = 3 * 60e3;
  // Les seules adresses qu'un bouton « Régler » peut ouvrir (PAGES_REGLAGE, _shared/pilotage.js).
  const LIENS_SURS = /^https:\/\/(github\.com|supabase\.com\/dashboard|app\.netlify\.com|app\.brevo\.com|dashboard\.stripe\.com|passio-app\.netlify\.app)\//;
  let derniere = 0, enCours = false, compte = null, gestesGithub = false, erreursLecture = {};

  // ─── Nœuds ────────────────────────────────────────────────────────────────
  function el(tag, cls, text) { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = String(text); return n; }
  function vider(id) { const n = $(id); while (n.firstChild) n.removeChild(n.firstChild); return n; }
  function carte(titre, etiquette, texte, couleur) {
    const c = el("article", "carte" + (couleur ? " " + couleur : ""));
    const t = el("div", "carte-tete");
    t.append(el("span", "carte-titre", titre));
    if (etiquette) t.append(el("span", "etiquette " + (couleur || "gris"), etiquette));
    c.append(t);
    if (texte) c.append(el("p", null, texte));
    return c;
  }
  function actions(c) { let a = c.querySelector(":scope > .carte-actions"); if (!a) { a = el("div", "carte-actions"); c.append(a); } return a; }
  function lien(c, url, texte) {
    if (!/^https:\/\/github\.com\//.test(String(url || ""))) return;
    const a = el("a", null, texte || "Ouvrir sur GitHub"); a.href = url; a.target = "_blank"; a.rel = "noopener";
    actions(c).append(a);
  }

  // ─── Un toucher, et c'est parti (2026-11-04) ──────────────────────────────
  // « Régler en un seul clic » : plus aucune boîte de confirmation du navigateur, qui
  // faisait deux touchers pour un. Le toucher ARME le geste, qui part seul au bout de 5 s ; le bouton
  // affiche « Annuler (5) » : retoucher annule, ce qui rattrape un doigt qui glisse.
  // Quitter la page fait partir le geste tout de suite : celui qui a touché
  // « Régler » puis verrouille son téléphone ne doit pas le retrouver en attente.
  const DELAI_ANNULER_MS = 5000;
  const delaiAnnuler = () => (Number.isFinite(window.PILOTAGE_DELAI_ANNULER_MS) ? window.PILOTAGE_DELAI_ANNULER_MS : DELAI_ANNULER_MS);
  const armes = new Set();
  function armer(b, partir) {
    const libelle = b.textContent, delai = delaiAnnuler(), fin = Date.now() + delai;
    const compter = () => { b.textContent = "Annuler (" + Math.max(1, Math.ceil((fin - Date.now()) / 1000)) + ")"; };
    const arreter = () => { clearTimeout(minuteur); clearInterval(rythme); armes.delete(arme); b.classList.remove("arme"); b.textContent = libelle; };
    const arme = {
      partir() { arreter(); partir(); },
      annuler() { arreter(); succes("Annulé : rien n'est parti."); relireSiAttendu(); },
    };
    b.style.setProperty("--delai", delai + "ms");
    b.classList.add("arme");
    compter();
    const rythme = setInterval(compter, 250);
    const minuteur = setTimeout(() => arme.partir(), delai);
    armes.add(arme);
    return arme;
  }
  /**
   * Un bouton à un toucher. `preparer` lit ce qu'il faut au toucher (un champ, un
   * aperçu) et rend ce qu'`action` recevra ; rien de rendu → rien n'est armé.
   */
  function toucher(b, preparer, action) {
    let arme = null;
    b.addEventListener("click", async () => {
      if (arme) { const a = arme; arme = null; a.annuler(); return; }
      if (b.disabled) return;
      let pret = true;
      if (preparer) {
        b.disabled = true;
        try { pret = await preparer(); }
        catch (e) { erreur("Refusé : " + e.message); pret = null; }
        b.disabled = false;
      }
      if (!pret) return;
      arme = armer(b, () => { arme = null; action(pret); });
    });
    return b;
  }
  async function envoyer(b, corps) {
    const libelle = b.textContent;
    b.disabled = true; b.textContent = "…";
    try {
      const r = await appeler(corps);
      succes((r && r.message) || "Fait.");
      // Ce qui est parti se VOIT sur le bouton, jusqu'à la relecture qui repeint la ligne.
      b.textContent = "Lancé ✓";
      await actualiser(true);
      // Une relance ou un essai se SUIVENT : leur résultat arrive dans la minute.
      if (corps && (corps.action === "relancer" || corps.action === "essai")) suivreRelance();
    } catch (e) { erreur("Refusé : " + e.message); b.disabled = false; b.textContent = libelle; }
  }
  // Une relance se SUIT (2026-11-07) : mesuré, quatre « Régler » en 70 s, quatre
  // analyses réussies, et une ligne identique après chacun — GitHub ne liste le
  // run que quelques secondes après l'envoi, l'analyse dure une demi-minute. Trois
  // relectures FRAÎCHES montrent « démarre », « analyse », puis le résultat, sans
  // rien toucher ; un nouveau geste repart de zéro.
  const SUIVI_RELANCE_MS = [12e3, 35e3, 70e3];
  let suiviMinuteurs = [];
  function suivreRelance() {
    suiviMinuteurs.forEach(clearTimeout);
    const pas = Array.isArray(window.PILOTAGE_SUIVI_RELANCE_MS) ? window.PILOTAGE_SUIVI_RELANCE_MS : SUIVI_RELANCE_MS;
    suiviMinuteurs = pas.map((ms) => setTimeout(() => { if (!$("app").hidden && document.visibilityState === "visible") actualiser(true); }, ms));
  }
  function boutonGeste(texte, corps, classe) {
    const b = el("button", "btn" + (classe ? " " + classe : ""), texte); b.type = "button";
    // `corps` peut être une fonction : elle lit un champ AU TOUCHER (couper une
    // fonctionnalité, écrire un bandeau). Rien à envoyer → rien n'est armé.
    toucher(b, () => (typeof corps === "function" ? corps() : corps), (fige) => envoyer(b, fige));
    return b;
  }
  function bouton(c, texte, corps) { const b = boutonGeste(texte, corps); actions(c).append(b); return b; }

  // Retour arrière (2026-10-13) : le pilote VOIT ce qu'il va faire. Le toucher
  // demande l'aperçu (version servie → version qui serait remise, revalidée côté
  // serveur), l'écrit sous le problème pendant les 5 s d'annulation, puis envoie la
  // cible de l'aperçu, que la fonction refuse si la situation a changé entre-temps.
  function dateCourte(v) {
    const t = Date.parse(String(v || ""));
    return Number.isFinite(t) ? new Date(t).toLocaleString("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "date inconnue";
  }
  function boutonRetourNu(texte, zone, classe) {
    const b = el("button", "btn" + (classe ? " " + classe : ""), texte); b.type = "button";
    toucher(b, async () => {
      const a = await appeler({ action: "retour_apercu" });
      const cible = (a && a.cible) || {}, courant = (a && a.courant) || {};
      let ap = zone.querySelector(".apercu");
      if (!ap) { ap = el("span", "apercu"); zone.append(ap); }
      ap.textContent = "Remet la version " + cible.commit + " (publiée le " + dateCourte(cible.publie) + ") à la place de " + courant.commit
        + " (publiée le " + dateCourte(courant.publie) + "). Le prochain déploiement de main remettra la version actuelle.";
      return cible;
    }, (cible) => envoyer(b, { action: "retour_arriere", cible: cible.id }));
    return b;
  }
  function boutonRetour(c, texte) { const b = boutonRetourNu(texte || "Remettre la version précédente", c, "btn-principal"); actions(c).append(b); return b; }

  /** Un chiffre clé : la valeur, ce qu'elle mesure, et une ligne de contexte (tendance). */
  function chiffre(v, libelle, couleur, sous) {
    const c = el("div", "chiffre" + (couleur ? " " + couleur : ""));
    c.append(el("b", null, v == null ? "—" : v), el("span", null, libelle));
    if (sous) c.append(el("small", "tendance" + (sous.classe ? " " + sous.classe : ""), sous.texte));
    return c;
  }
  /** La tendance rendue par la fonction → une ligne : ▲ +3 vs 7 j d'avant (verte si bonne nouvelle). */
  function ligneTendance(t, periode) {
    if (!t || typeof t !== "object") return null;
    const fleche = t.sens === "hausse" ? "▲" : t.sens === "baisse" ? "▼" : "=";
    const delta = Number(t.delta) || 0;
    return { texte: fleche + " " + (delta > 0 ? "+" : "") + delta + " vs " + periode, classe: t.bon === true ? "bon" : t.bon === false ? "mauvais" : "" };
  }
  function ilYA(v) {
    const t = typeof v === "number" ? v : Date.parse(String(v));
    if (!Number.isFinite(t)) return "date inconnue";
    const s = Math.max(0, (Date.now() - t) / 1000);
    if (s < 60) return "à l'instant";
    if (s < 3600) return "il y a " + Math.round(s / 60) + " min";
    if (s < 172800) return "il y a " + Math.round(s / 3600) + " h";
    return "il y a " + Math.round(s / 86400) + " j";
  }
  function duree(ms) {
    const m = Math.round(Number(ms) / 60e3);
    if (!Number.isFinite(m)) return "?";
    return m < 60 ? m + " min" : m < 2880 ? Math.round(m / 60) + " h" : Math.round(m / 1440) + " j";
  }
  function taille(o) {
    if (o == null) return "—";
    const u = ["o", "Ko", "Mo", "Go", "To"]; let i = 0, v = Number(o);
    while (v >= 1024 && i < u.length - 1) { v /= 1024; i++; }
    return (v >= 10 || i === 0 ? Math.round(v) : Number(v.toFixed(1))).toString().replace(".", ",") + " " + u[i];
  }
  // « Non lu », avec la raison quand la fonction la connaît : un bloc vide ou un
  // zéro passerait pour une mesure.
  // La réception des notifications (accusés du service worker, _shared/reception.js).
  // « Reçue » = affichée par l'appareil, jamais « lue » ; sans accusé, « en
  // attente » pendant 10 min, puis « non reçue ».
  function rendreReception(zone, r) {
    if (!r) {
      const raison = erreursLecture.reception;
      zone.append(carte("Réception des alertes", "Non lu", "Cette partie n'a pas pu être lue" + (raison ? " (" + raison + ")" : "") + ".", "gris"));
      return;
    }
    const a = r.derniereAlerte || { etat: "aucune" };
    const sur = (x) => x.recus + " appareil(s) sur " + x.acceptes;
    // Lequel s'est tu : la famille du navigateur (le service de notification), jamais qui.
    const NOMS_SERVICES = { chrome: "Chrome", edge: "Edge (Windows)", apple: "Safari (Apple)", firefox: "Firefox", autre: "autre navigateur" };
    const muets = (Array.isArray(a.appareils) ? a.appareils : []).filter((x) => x && !x.recu).map((x) => NOMS_SERVICES[x.service] || "autre navigateur");
    // Un ESSAI (2026-11-07 : sans alerte depuis 7 jours, la veille en envoie un, de
    // jour) se dit essai, jamais alerte.
    const T = a.essai
      ? { recue: "Dernier essai des alertes reçu", nonMesuree: "Dernier essai non mesuré", envoyee: "Dernier essai envoyé", nonRecue: "Dernier essai non reçu", personne: "Dernier essai : aucun appareil", ancienne: "Dernier essai des alertes" }
      : { recue: "Dernière alerte reçue", nonMesuree: "Dernière alerte non mesurée", envoyee: "Dernière alerte envoyée", nonRecue: "Dernière alerte non reçue", personne: "Dernière alerte : aucun appareil", ancienne: "Dernière alerte" };
    if (a.etat === "recue") zone.append(carte(T.recue, "Reçue", sur(a) + (Number.isFinite(a.delaiMs) ? ", " + Math.max(1, Math.round(a.delaiMs / 1000)) + " s après l'envoi" : "") + " · " + ilYA(a.le) + (muets.length ? " · pas d'accusé de : " + muets.join(", ") : ""), muets.length ? "orange" : "vert"));
    else if (a.etat === "non_mesuree") zone.append(carte(T.nonMesuree, "Non mesurée", "Envoyée " + ilYA(a.le) + " : la réception n'a pas pu être mesurée (" + (a.raison === "sans_adresse" ? "adresse d'accusé absente" : a.raison === "abonnements_illisibles" ? "abonnements illisibles" : "mesure impossible") + ").", "orange"));
    else if (a.etat === "en_attente") zone.append(carte(T.envoyee, "En attente", ilYA(a.le) + " : pas encore d'accusé de l'appareil.", "gris"));
    else if (a.etat === "non_recue") zone.append(carte(T.nonRecue, "Aucun accusé", "Envoyé" + (a.essai ? "" : "e") + " " + ilYA(a.le) + " à " + a.acceptes + " appareil(s), aucun n'a accusé. Rouvre PASSIO sur ton téléphone et vérifie les notifications.", "orange"));
    else if (a.etat === "aucun_appareil") zone.append(carte(T.personne, "Personne", "Le service de notification ne l'a accepté" + (a.essai ? "" : "e") + " pour aucun appareil.", "orange"));
    else if (a.etat === "ancienne") zone.append(carte(T.ancienne, "Ancienne", ilYA(a.le) + " : trop ancienne pour être jugée (les accusés vivent 3 jours).", "gris"));
    else zone.append(carte("Aucune alerte depuis 48 h", "Calme", "Un essai part de jour quand rien n'a sonné depuis 7 jours : la réception se mesure alors sans attendre une panne.", "gris"));
    const rp = r.rappels;
    if (rp && rp.etat === "mesure") zone.append(carte("Rappels d'activité reçus (24 h)", Math.round(rp.taux * 100) + " %", rp.recus + " reçus sur " + rp.envoyes + " envoyés" + (rp.enAttente ? " · " + rp.enAttente + " en attente" : ""), rp.taux >= 0.8 ? "vert" : "orange"));
    else if (rp && rp.etat === "partiel") zone.append(carte("Rappels d'activité (24 h)", "Partiel", "La lecture des accusés a touché son plafond : pas de taux, au moins " + rp.recus + " reçus sur " + rp.envoyes + ".", "gris"));
    else if (rp) zone.append(carte("Rappels d'activité (24 h)", "Trop peu", rp.envoyes + " envoi(s) jugeable(s) : il en faut 5 pour un taux" + (rp.enAttente ? " · " + rp.enAttente + " en attente" : "") + ".", "gris"));
    // Les appels (notify-call, 2026-11-07) : même règle que les rappels, sur un
    // ÉCHANTILLON (un appel sur N porte un accusé) — l'écran le dit. Une fonction
    // d'avant ce lot ne rend pas `appels` : aucune carte, jamais un faux zéro.
    const ap = r.appels;
    const ech = Number(ap && ap.echantillon) > 1 ? " · un appel sur " + Number(ap.echantillon) + " est mesuré" : "";
    // Appels COUPÉS (pilote, `APPELS_ACTIFS`) et rien dans la fenêtre : on dit pourquoi
    // il n'y a rien à mesurer, au lieu d'un « 0 appel mesuré » qui laisserait croire
    // que des appels passent sans être mesurés.
    if (ap && ap.actifs === false && !ap.envoyes && !ap.enAttente) zone.append(carte("Appels (24 h)", "Coupés", "Les appels sont coupés pendant le pilote : aucune push d'appel ne part, il n'y a rien à mesurer. La mesure démarre avec eux" + (ech ? " (" + ech.slice(3) + ")" : "") + ".", "gris"));
    else if (ap && ap.etat === "mesure") zone.append(carte("Appels reçus (24 h)", Math.round(ap.taux * 100) + " %", ap.recus + " reçus sur " + ap.envoyes + " appels mesurés" + (ap.enAttente ? " · " + ap.enAttente + " en attente" : "") + ech, ap.taux >= 0.8 ? "vert" : "orange"));
    else if (ap && ap.etat === "partiel") zone.append(carte("Appels (24 h)", "Partiel", "La lecture des accusés a touché son plafond : pas de taux, au moins " + ap.recus + " reçus sur " + ap.envoyes + " appels mesurés" + ech + ".", "gris"));
    else if (ap) zone.append(carte("Appels (24 h)", "Trop peu", ap.envoyes + " appel(s) mesuré(s) jugeable(s) : il en faut 5 pour un taux" + (ap.enAttente ? " · " + ap.enAttente + " en attente" : "") + ech + ".", "gris"));
    // Les notifications sociales (notify-call, 2026-11-07) : une sur N porte un accusé,
    // l'écran le dit. Au-delà d'une page de notes, le taux porte sur les plus récentes
    // et le titre dit DEPUIS QUAND (`depuis`) — une fenêtre plus courte, jamais « partiel ».
    // Une fonction d'avant ce lot ne rend pas `notifs` : aucune carte, jamais un faux zéro.
    const nf = r.notifs;
    const echN = Number(nf && nf.echantillon) > 1 ? " · une notification sur " + Number(nf.echantillon) + " est mesurée" : "";
    const fenN = nf && nf.depuis ? ilYA(nf.depuis).replace("il y a ", "depuis ") : "24 h";
    // Une notification sociale se juge après son TTL (`jugeApresMs`, 70 min) : la carte
    // dit l'âge d'attente que le bilan applique, jamais un délai écrit ici.
    const jugN = Number(nf && nf.jugeApresMs) > 0 ? Math.round(Number(nf.jugeApresMs) / 60e3) : 0;
    const attN = nf && nf.enAttente ? " · " + nf.enAttente + (jugN ? " de moins de " + jugN + " min" : " en attente") : "";
    if (nf && nf.etat === "mesure") zone.append(carte("Notifications sociales reçues (" + fenN + ")", Math.round(nf.taux * 100) + " %", nf.recus + " reçues sur " + nf.envoyes + " mesurées" + attN + echN
      + (nf.depuis ? " · le volume dépasse une lecture : les plus récentes seulement" : "")
      + (nf.taux < 0.8 ? " · un appareil qui n'a pas rouvert PASSIO depuis la mise à jour n'accuse pas encore" : ""), nf.taux >= 0.8 ? "vert" : "orange"));
    else if (nf && nf.etat === "partiel") zone.append(carte("Notifications sociales (" + fenN + ")", "Partiel", "La lecture des accusés a touché son plafond : pas de taux, au moins " + nf.recus + " reçues sur " + nf.envoyes + " mesurées" + echN + ".", "gris"));
    else if (nf) zone.append(carte("Notifications sociales (" + fenN + ")", "Trop peu", nf.envoyes + " notification(s) mesurée(s) jugeable(s) : il en faut 5 pour un taux" + attN + echN + ".", "gris"));
    if (r.tronque) zone.append(carte("Réception : lecture partielle", "Partielle", "Les accusés dépassent ce que la lecture parcourt : les nombres sont des minimums.", "gris"));
  }
  function nonLu(id, titre, partie) {
    const raison = erreursLecture[partie || id];
    vider(id).append(carte(titre, "Non lu", "Cette partie n'a pas pu être lue" + (raison ? " (" + raison + ")" : "") + ".", "gris"));
  }
  function graphe(id, serie) {
    const g = vider(id);
    const s = Array.isArray(serie) ? serie : [];
    g.hidden = !s.length;
    const max = Math.max(1, ...s.map((x) => Number(x.n) || 0));
    s.forEach((x, i) => {
      const n = Number(x.n) || 0;
      const b = el("div", "barre-j" + (n ? "" : " zero"));
      b.style.height = Math.max(2, Math.round((n / max) * 100)) + "%";
      b.title = x.jour + " : " + n;
      if (i === 0 || i === s.length - 1) b.append(el("span", null, String(x.jour || "").slice(5).replace("-", "/")));
      g.append(b);
    });
  }
  function miniGraphe(serie) {
    const g = el("div", "mini-graphe");
    const s = Array.isArray(serie) ? serie : [];
    const max = Math.max(1, ...s.map((x) => Number(x.n) || 0));
    s.forEach((x) => { const b = el("span", Number(x.n) ? "" : "zero"); b.style.height = Math.max(6, Math.round((Number(x.n) / max) * 100)) + "%"; b.title = x.jour + " : " + x.n; g.append(b); });
    return g;
  }

  // ─── Écrans ───────────────────────────────────────────────────────────────
  function ecran(nom) {
    $("ecranConnexion").hidden = nom !== "connexion";
    $("ecranRefus").hidden = nom !== "refus";
    $("ecranSecondFacteur").hidden = nom !== "second";
    $("app").hidden = nom !== "app";
    if (nom === "app") dessinerMarche();
  }
  function erreur(t) { const b = $("bandeauErreur"); b.hidden = !t; b.textContent = t || ""; }
  $("bandeauErreur").addEventListener("click", () => erreur(""));
  let minuteurOk = null;
  function succes(t) { const b = $("bandeauOk"); b.hidden = !t; b.textContent = t || ""; clearTimeout(minuteurOk); minuteurOk = setTimeout(() => { b.hidden = true; }, 6000); }
  function majEtat() {
    const e = $("etatMaj");
    const age = derniere ? Date.now() - derniere : 0;
    const perime = !!derniere && age > PERIME_MS && !enCours;
    const p = $("perime");
    p.hidden = !perime;
    if (perime) p.textContent = "Ces informations datent de " + ilYA(derniere).replace("il y a ", "") + " : la dernière lecture a échoué. Touche ↻ pour réessayer.";
    $("verdict").classList.toggle("perime", perime);
    if (!navigator.onLine) { e.textContent = "Hors ligne"; e.className = "etat-maj hors-ligne"; return; }
    e.className = "etat-maj" + (perime ? " hors-ligne" : ""); e.textContent = derniere ? "Mis à jour " + ilYA(derniere) : "Chargement…";
  }

  // Navigation : l'accueil, et des pages qu'on quitte par « ‹ » ou par le bouton
  // retour du téléphone (sans l'historique, il fermait l'application installée).
  const VUES_LIEN = ["croissance", "details", "reglages", "commercial"];
  function afficher(id) {
    document.querySelectorAll(".onglet").forEach((o) => o.classList.toggle("actif", o.id === id));
    $("titreOnglet").textContent = ($(id) && $(id).dataset.titre) || "Pilotage";
    $("retour").hidden = id === "accueil";
    window.scrollTo(0, 0);
    if (id === "accueil") dessinerMarche();
    if (id === "inscrits" && !inscritsCharges.length) chargerInscrits();
    if (id === "connectes" && !connectesCharges.length) chargerConnectes();
    if (id === "ouvertures" && !ouverturesChargees.length) chargerOuvertures();
    if (id === "reglages") rendreSecondFacteur();
    if (id === "commercial") chargerCommercial();
  }
  function aller(id) { history.pushState({ vue: id, depuisPage: true }, "", "#" + id); afficher(id); }

  // ─── Direction commerciale (2026-12-13) ───────────────────────────────────
  // Sa propre fonction (`commercial`) et ses propres tables : une panne ici ne
  // touche ni l'accueil ni la veille. Les nombres viennent de commercial_etat()
  // (préparé ≠ envoyé ≠ délivré ≠ répondu) ; les inscrits, du lien suivi
  // utm_source=prospection (onglet Croissance).
  const FONCTION_COMMERCIAL = cfg.url + "/functions/v1/commercial";
  let periodeCom = "jour";
  async function appelerCommercial(corps) {
    const { data } = await sb.auth.getSession();
    const jeton = data && data.session && data.session.access_token;
    if (!jeton) throw new Error("non connecté");
    const r = await fetch(FONCTION_COMMERCIAL, { method: "POST", cache: "no-store", headers: { "Content-Type": "application/json", Authorization: "Bearer " + jeton, apikey: cfg.anon }, body: JSON.stringify(corps) });
    let j = null; try { j = await r.json(); } catch (_e) { /* */ }
    if (!r.ok) throw new Error((j && j.error) || ("HTTP " + r.status));
    return j;
  }
  async function chargerCommercial() {
    const etat = $("comEtat");
    etat.textContent = "Chargement…";
    try { rendreCommercial(await appelerCommercial({ action: "etat" })); etat.textContent = "Mis à jour à " + new Date().toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }); }
    catch (e) { etat.textContent = "Direction commerciale indisponible : " + e.message + " (fonction pas encore déployée ou migration non appliquée ?)"; }
  }
  const NOMS_PERIODES = { jour: "Aujourd'hui", semaine: "7 jours", mois: "30 jours", total: "Depuis le début" };
  function rendreCommercial(d) {
    const rg = d.reglages || {}, per = (d.periodes || {})[periodeCom] || {};
    // Interrupteur et ce qui bloque.
    const z = vider("comInterrupteur");
    const bloque = [];
    if (rg.arret_urgence) bloque.push("arrêt d'urgence posé");
    if (!d.fournisseur) bloque.push("aucun compte d'envoi (secret COMMERCIAL_BREVO_API_KEY ou COMMERCIAL_RESEND_API_KEY)");
    if (!rg.expediteur_email) bloque.push("adresse d'expéditeur dédiée");
    if (!rg.lien_linkedin) bloque.push("lien LinkedIn officiel");
    const actif = !!rg.envois_actifs && !rg.arret_urgence;
    const c = carte("Envois automatiques", actif ? (bloque.length ? "Bloqués" : "Actifs") : "Coupés", actif && !bloque.length
      ? "Les e-mails partent seuls, " + (rg.heure_debut === 0 && rg.heure_fin === 24 ? "24 h/24" : "de " + rg.heure_debut + " h à " + rg.heure_fin + " h") + ", avec montée en charge (plafond " + rg.quota_max_jour + "/jour)."
      : (bloque.length ? "Manque : " + bloque.join(" · ") + "." : "La recherche et la qualification continuent ; rien ne part."), actif && !bloque.length ? "vert" : bloque.length ? "orange" : "gris");
    const a = actions(c);
    const bt = el("button", "btn btn-plein", actif ? "Couper les envois" : "Activer les envois");
    bt.type = "button";
    bt.addEventListener("click", () => armer(bt, () => regler({ envois_actifs: !actif, arret_urgence: false })));
    a.append(bt);
    if (!rg.arret_urgence) { const u = el("button", "btn", "Arrêt d'urgence"); u.type = "button"; u.addEventListener("click", () => armer(u, () => regler({ arret_urgence: true, envois_actifs: false }))); a.append(u); }
    z.append(c);
    // Coordonnées d'envoi : jamais inventées, posées ici par Benjamin.
    const f = carte("Coordonnées d'envoi", null, "Adresse d'expéditeur (domaine d'envoi dédié), adresse où arrivent les réponses, page LinkedIn officielle.", "gris");
    const champs = [["expediteur_email", "Expéditeur : adresse du domaine d’envoi dédié", "email"], ["reponse_a", "Réponses à", "email"], ["lien_linkedin", "https://www.linkedin.com/company/…", "url"]];
    for (const [cle, ph, type] of champs) {
      const i = el("input"); i.type = type; i.placeholder = ph; i.value = rg[cle] || ""; i.dataset.cle = cle;
      i.style.cssText = "display:block;width:100%;box-sizing:border-box;margin:6px 0;padding:10px;font-size:16px;border-radius:10px";
      f.append(i);
    }
    const ok = el("button", "btn btn-plein", "Enregistrer"); ok.type = "button";
    ok.addEventListener("click", () => { const p = {}; f.querySelectorAll("input[data-cle]").forEach((i) => { p[i.dataset.cle] = i.value.trim(); }); regler(p); });
    actions(f).append(ok);
    z.append(f);
    // Chiffres de la période.
    const ch = vider("comChiffres");
    ch.append(
      chiffre(per.decouverts, "contacts découverts"), chiffre(d.a_contacter, "qualifiés à contacter"),
      chiffre(per.envoyes, "e-mails envoyés"), chiffre(per.delivres, "délivrés"), chiffre(per.videos, "avec la vidéo jointe"),
      chiffre(per.repondus, "réponses"), chiffre(per.erreurs, "erreurs d'envoi", per.erreurs ? "orange" : null),
      chiffre(per.oppositions, "désinscriptions"), chiffre(per.visites, "visites venues des e-mails"), chiffre(per.inscrits, "inscriptions venues des e-mails"),
    );
    // Agents.
    const ag = vider("comAgents");
    for (const x of d.agents || []) {
      const vieux = x.dernier_battement ? (Date.now() - Date.parse(x.dernier_battement)) : null;
      const couleur = !x.actif ? "gris" : vieux == null ? "gris" : vieux > 30 * 3600e3 ? "orange" : "vert";
      const k = carte(x.nom, !x.actif ? "Suspendu" : vieux == null ? "Pas encore passé" : "Vu " + ilYA(x.dernier_battement), (x.dernier_etat || x.role) + (x.compteur_jour ? " · " + x.compteur_jour + " aujourd'hui" : ""), couleur);
      const b = el("button", "btn", x.actif ? "Suspendre" : "Relancer"); b.type = "button";
      b.addEventListener("click", () => armer(b, () => regler({ agent: x.id, actif: !x.actif })));
      actions(k).append(b);
      ag.append(k);
    }
    // Ce qui marche, ce qui part, ce qui casse.
    const lignes = (id, liste, f) => { const n = vider(id); if (!liste || !liste.length) { n.append(el("p", "discret", "Rien pour l'instant.")); return; } for (const x of liste) n.append(carte(...f(x))); };
    lignes("comPassions", d.passions, (x) => [x.passion, x.reponses + " réponse(s)", x.contactes + " contacté(s) sur " + x.total + " trouvé(s)"]);
    lignes("comTerritoires", d.territoires, (x) => [x.territoire, x.reponses + " réponse(s)", x.contactes + " contacté(s) sur " + x.total + " trouvé(s)"]);
    lignes("comPartenariats", d.partenariats, (x) => [x.nom, x.statut === "partenaire" ? "Partenaire" : "Intéressé", x.passion || "", "vert"]);
    lignes("comEnvois", d.derniers_envois, (x) => [x.nom, x.statut, [x.passion, x.commune, x.piece_jointe ? "vidéo jointe" : "lien vidéo", ilYA(x.cree_le)].filter(Boolean).join(" · "), x.statut === "erreur" || x.statut === "rebond" ? "orange" : "vert"]);
    lignes("comJournal", d.journal, (x) => [x.message, x.niveau === "incident" ? "Incident" : x.niveau === "alerte" ? "Alerte" : "Info", (x.agent ? x.agent + " · " : "") + ilYA(x.cree_le), x.niveau === "incident" ? "rouge" : x.niveau === "alerte" ? "orange" : "gris"]);
  }
  async function regler(p) {
    try { await appelerCommercial({ action: "regler", ...p }); await chargerCommercial(); }
    catch (e) { $("comEtat").textContent = "Échec : " + e.message; }
  }
  document.querySelectorAll("[data-com-periode]").forEach((b) => b.addEventListener("click", () => {
    periodeCom = b.dataset.comPeriode;
    document.querySelectorAll("[data-com-periode]").forEach((x) => x.classList.toggle("actif", x === b));
    $("comPeriodeTitre").textContent = NOMS_PERIODES[periodeCom];
    chargerCommercial();
  }));
  const vueDuLien = () => {
    if (history.state && history.state.vue) return history.state.vue;
    const h = location.hash.slice(1);
    return VUES_LIEN.includes(h) ? h : "accueil";
  };
  window.addEventListener("popstate", () => afficher(vueDuLien()));
  $("retour").addEventListener("click", () => {
    if ($("retour").hidden) return;
    // Caché tout de suite : history.back() n'agit qu'un instant plus tard, et un double toucher
    // reculerait deux fois, jusqu'à quitter le pilotage.
    if (history.state && history.state.depuisPage) { $("retour").hidden = true; history.back(); return; }
    history.replaceState(null, "", location.pathname); afficher("accueil");
  });
  document.querySelectorAll("[data-tab]").forEach((b) => b.addEventListener("click", () => aller(b.dataset.tab)));

  // ─── Appels ───────────────────────────────────────────────────────────────
  let pageQuittee = false;
  async function appeler(corps) {
    const { data } = await sb.auth.getSession();
    const jeton = data && data.session && data.session.access_token;
    if (!jeton) { const e = new Error("non connecté"); e.status = 401; throw e; }
    const action = (corps && corps.action) || "etat";
    const r = await fetch(FONCTION, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + jeton, apikey: cfg.anon },
      body: JSON.stringify(corps || { action: "etat" }),
      cache: "no-store",
      // Un geste doit arriver même si la page se ferme juste après son départ (voir `armer`).
      keepalive: pageQuittee && action !== "etat",
    });
    let j = null; try { j = await r.json(); } catch (_e) { /* corps illisible */ }
    if (!r.ok) { const e = new Error((j && j.error) || ("HTTP " + r.status)); e.status = r.status; throw e; }
    return j;
  }

  // ─── Rendu ────────────────────────────────────────────────────────────────
  function rendre(d) {
    gestesGithub = !!d.gestesGithub;
    erreursLecture = (d.erreursLecture && typeof d.erreursLecture === "object") ? d.erreursLecture : {};
    rendreVerdict(d, rendreAFaire(d));
    rendreCroissanceAccueil(d);
    rendreSeuils(d);
    rendreChiffres(d);
    rendreNouveauxComptes(d);
    rendreSite(d);
    rendreErreurs(d);
    rendreUtilisateurs(d);
    rendreMachines(d);
    rendreParcours(d);
    rendreVeille(d);
    rendreCapacite(d);
    rendreCroissance(d);
    rendreHistorique(d);
    rendreReglages(d);
  }

  // Le voyant reste celui du serveur (`verdictAffiche` : jamais de vert sans avoir
  // tout lu). La phrase dessous dit ce qu'il y a à faire ; les raisons ne reviennent
  // que si aucune ligne ne les porte, et ce qui n'a pas été lu est toujours dit.
  function rendreVerdict(d, liste) {
    const v = d.verdict || { couleur: "gris", titre: "Pas de nouvelles", raisons: [] };
    $("verdict").className = "verdict " + v.couleur;
    $("panneau").className = "panneau " + v.couleur;
    $("verdictTitre").textContent = v.titre;
    const raisons = (Array.isArray(v.raisons) ? v.raisons : []).map(String);
    const nonLus = raisons.filter((r) => /^non lu/.test(r));
    const n = liste.problemes;
    const prevenu = d.alertes && d.alertes.appareils ? " Tu seras prévenu ici si quelque chose casse." : "";
    const phrase = liste.indisponible ? [] : n > 1 ? [n + " choses à régler."] : n === 1 ? ["1 chose à régler."]
      : liste.enCours ? ["Rien à régler : les machines s'en occupent."]
      : v.couleur === "vert" || !raisons.length ? ["Rien à régler." + prevenu] : raisons.filter((r) => !/^non lu/.test(r)).slice(0, 3);
    $("verdictDetail").textContent = phrase.concat(nonLus).join(" ");
  }

  // Une ligne : ce qui est cassé, ce que le bouton va faire, et le bouton. Le reste
  // (la référence technique, refuser, fermer, voir sur GitHub) se déplie en touchant
  // le texte. Les textes de tiers (titres d'issue, messages d'erreur, motifs) passent
  // par textContent.
  function lienReglage(g, classe) {
    if (!LIENS_SURS.test(String(g.ouvrir))) return null;
    const a = el("a", classe, g.libelle); a.href = g.ouvrir; a.target = "_blank"; a.rel = "noopener";
    return a;
  }
  function boutonPrincipal(g, zone) {
    if (g.ouvrir) return lienReglage(g, "btn btn-regler");
    if (g.special === "retour") return boutonRetourNu(g.libelle, zone, "btn-regler");
    if (g.special === "relire") {
      const b = el("button", "btn btn-regler", g.libelle); b.type = "button";
      b.addEventListener("click", () => actualiser(true));
      return b;
    }
    if (!g.corps || typeof g.corps !== "object" || typeof g.corps.action !== "string") return null;
    return boutonGeste(g.libelle, g.corps, "btn-regler");
  }
  function libelleLien(x) {
    const id = String(x.id || "");
    return id.startsWith("pr:") ? "Voir le détail" : id.startsWith("run:") ? "Voir l'exécution" : "Ouvrir sur GitHub";
  }
  const lignesOuvertes = new Set();
  // ─── Ce que le pilote LIT d'un contenu (cartes de modération, 2026-12-24) ───
  // Des MORCEAUX : chacun a son libellé (posé par le serveur, d'une liste fermée) et son texte (écrit par
  // l'auteur du contenu, rendu en TEXTE dans un bloc À PART) — un contenu ne peut pas écrire de faux libellés.
  // ⚠️ RIEN n'est coupé à l'écran : c'est sur ce texte que « La rétablir » et « Rien à signaler » se décident.
  // (Il vivait dans `.ligne-detail`, bornée à trois lignes : sur un téléphone, les trois quarts de la carte —
  // la fin du texte, les mots posés sur l'image, « Extrait partiel » — n'étaient pas à l'écran.)
  // « Lire en entier » va chercher le contenu complet (`moderation_lire`) ; il reste affiché d'une relecture
  // de l'écran à l'autre, tant que l'extrait de la carte n'a pas changé.
  const lecturesEntieres = new Map();
  function blocLecture(id, lecture) {
    if (!lecture || typeof lecture !== "object") return null;
    const parties = (l) => (Array.isArray(l.parties) ? l.parties : []).filter((p) => p && typeof p.texte === "string" && typeof p.libelle === "string");
    if (!lecture.avert && !parties(lecture).length && !lecture.lire) return null;
    // Une lecture entière reste affichée d'une relecture à l'autre TANT QUE le contenu est le même : c'est sa
    // MARQUE (une empreinte du contenu, posée par la base) qui le dit — pas l'extrait, qu'une réécriture au
    // milieu d'un long texte ne change pas, et que la carte d'un signalement n'a pas. Sans marque, rien n'est gardé.
    const marque = typeof lecture.marque === "string" && lecture.marque ? lecture.marque : "";
    const source = JSON.stringify(lecture);
    const z = el("div", "ligne-lecture");
    const peindre = (l) => {
      while (z.firstChild) z.removeChild(z.firstChild);
      z.classList.toggle("entiere", l.entier === true);
      if (l.avert) z.append(el("p", "lecture-avert", l.avert));
      if (typeof l.note === "string" && l.note) z.append(el("p", "lecture-note", l.note));
      parties(l).forEach((p) => {
        const m = el("div", "lecture-partie");
        m.append(el("span", "lecture-libelle", p.libelle), el("blockquote", "lecture-texte", p.texte));
        if (p.fin || p.coupe) m.append(el("span", "lecture-coupe", "[…]"));
        if (typeof p.fin === "string" && p.fin) m.append(el("blockquote", "lecture-texte", p.fin));
        z.append(m);
      });
      const lire = l.lire && typeof l.lire === "object" && l.lire.action === "moderation_lire" ? l.lire : null;
      if (!lire) return;
      const b = el("button", "btn lecture-lire", parties(l).length ? "Lire en entier" : "Lire le contenu"); b.type = "button";
      b.addEventListener("click", async (e) => {
        // Dans un résumé dépliable, un toucher sur ce bouton ne doit pas replier la carte.
        e.preventDefault(); e.stopPropagation();
        if (b.disabled) return;
        b.disabled = true; b.textContent = "…";
        try {
          const r = await appeler({ action: "moderation_lire", type: String(lire.type || ""), id: String(lire.id || "") });
          if (!r || !r.lecture || !Array.isArray(r.lecture.parties)) throw new Error("réponse illisible");
          const entiere = { ...r.lecture, entier: true, lire: null };
          if (id && marque) {
            lecturesEntieres.set(id, { source, lecture: entiere });
            if (lecturesEntieres.size > 30) lecturesEntieres.delete(lecturesEntieres.keys().next().value);
          }
          peindre(entiere);
        } catch (err) { erreur("Lecture refusée : " + err.message); b.disabled = false; b.textContent = "Réessayer la lecture"; }
      });
      z.append(b);
    };
    const gardee = id && marque ? lecturesEntieres.get(id) : null;
    if (id && gardee && gardee.source !== source) lecturesEntieres.delete(id);
    peindre(gardee && gardee.source === source ? gardee.lecture : lecture);
    return z;
  }
  function ligne(x) {
    const c = el("article", "ligne" + (x.couleur ? " " + x.couleur : ""));
    const gestes = (Array.isArray(x.gestes) ? x.gestes : []).filter((g) => g && (g.corps || g.special || g.ouvrir));
    const principal = gestes.find((g) => g.principal);
    const autres = gestes.filter((g) => g !== principal);
    const url = /^https:\/\/github\.com\//.test(String(x.url || "")) ? x.url : null;
    const titre = el("span", "ligne-titre", x.titre);
    const vus = [titre];
    if (x.quoi) vus.push(el("span", "ligne-quoi", x.quoi));
    const lecture = blocLecture(x.id, x.lecture);
    // Ce qu'un contenu donne à lire passe par `lecture` (jamais borné). Sur une carte de l'agent, `detail` n'en est
    // que le repli pour une page ancienne (`detailRepli`) ; sur celle d'un signalement, c'est le MOTIF du membre :
    // il reste affiché, avec « Lire le contenu » dessous.
    if (x.detail && !(lecture && x.detailRepli === true)) vus.push(el("span", "ligne-detail", x.detail));
    const suite = [];
    if (x.reference) suite.push(el("span", "ligne-reference", x.reference));
    if (autres.length || url) {
      const zone = el("div", "ligne-decisions");
      autres.forEach((g) => { const n = g.ouvrir ? lienReglage(g) : boutonGeste(g.libelle, g.corps); if (n) zone.append(n); });
      if (url) { const a = el("a", null, libelleLien(x)); a.href = url; a.target = "_blank"; a.rel = "noopener"; zone.append(a); }
      suite.push(zone);
    }
    // Replié quand un bouton suffit, ou qu'une machine s'en occupe. Une décision qu'aucune
    // machine ne prend (un signalement) et un geste « pour info » gardent tout sous les yeux.
    // ⚠️ Une carte qui donne un contenu à LIRE ne se replie jamais, et ses décisions viennent APRÈS le texte : dans
    // un repli, « La rétablir » se trouvait au-dessus du texte — on rétablissait sans avoir fait défiler.
    let visible;
    if ((principal || x.enCours) && suite.length && !lecture) {
      const repli = el("details", "ligne-texte");
      visible = el("summary");
      visible.append(...vus);
      titre.classList.add("depliable");
      repli.append(visible, ...suite);
      // Une relecture repeint tout, chaque minute : ce qu'on est en train de lire reste ouvert.
      repli.open = lignesOuvertes.has(x.id);
      repli.addEventListener("toggle", () => { if (repli.open) lignesOuvertes.add(x.id); else lignesOuvertes.delete(x.id); });
      c.append(repli);
    } else if (lecture && principal) {
      // Un bouton principal à droite du titre : le texte prend toute la largeur DESSOUS, et les autres décisions après lui.
      visible = el("div", "ligne-texte");
      visible.append(...vus);
      c.append(visible);
    } else {
      visible = el("div", "ligne-texte");
      // Le texte AVANT les boutons : on lit, puis on décide.
      visible.append(...vus, ...(lecture ? [lecture] : []), ...suite);
      c.append(visible);
    }
    const b = principal ? boutonPrincipal(principal, visible) : null;
    if (b) c.append(b);
    if (lecture && !lecture.parentNode) {
      lecture.classList.add("large"); c.append(lecture);
      if (suite.length) { const apres = el("div", "ligne-texte ligne-apres"); apres.append(...suite); c.append(apres); }
    }
    return c;
  }

  // Au plus trois problèmes d'un coup : la croissance reste sur le même écran.
  const PROBLEMES_VISIBLES = 3;
  let afaireDeplie = false, aRegler = [];
  function rendreAFaire(d) {
    const z = vider("afaire"), info = vider("pourInfo"), ec = vider("enCours");
    const suite = $("afaireSuite"), tout = $("toutRegler");
    aRegler = [];
    if (!Array.isArray(d.aFaire)) {
      // Une fonction qui ne rend pas la liste (pas encore mise à jour) : jamais un faux « rien à régler ».
      z.append(ligne({ titre: "Liste indisponible", quoi: "La fonction « pilotage » n'a pas rendu la liste : elle n'est sans doute pas encore à jour. Réessaie dans quelques minutes.", couleur: "gris" }));
      suite.hidden = true; tout.hidden = true; $("enCoursZone").hidden = true; $("pourInfoRepli").hidden = true;
      return { problemes: 0, enCours: 0, indisponible: true };
    }
    // Une ancienne fonction pouvait déduire une urgence SMTP des profils créés.
    const toutes = d.aFaire.filter((x) => x && x.id !== "capacite:emails");
    const problemes = toutes.filter((x) => x.prio <= 1 && !x.enCours);
    const enCoursListe = toutes.filter((x) => x.enCours);
    const pourInfo = toutes.filter((x) => x.prio >= 2 && !x.enCours);
    const visibles = afaireDeplie ? problemes : problemes.slice(0, PROBLEMES_VISIBLES);
    visibles.forEach((x) => z.append(ligne(x)));
    const caches = problemes.length - visibles.length;
    suite.hidden = !caches;
    suite.textContent = caches === 1 ? "Voir le dernier" : "Voir les " + caches + " autres";
    // « Tout régler » : les gestes `tout` de chaque problème, une seule fois chacun.
    const vus = new Set();
    problemes.forEach((x) => {
      const g = (Array.isArray(x.gestes) ? x.gestes : []).find((y) => y && y.principal && y.tout && y.corps);
      if (!g) return;
      const cle = JSON.stringify(g.corps);
      if (!vus.has(cle)) { vus.add(cle); aRegler.push(g.corps); }
    });
    tout.hidden = aRegler.length < 2;
    tout.textContent = "Tout régler (" + aRegler.length + ")";
    $("enCoursZone").hidden = !enCoursListe.length;
    enCoursListe.forEach((x) => ec.append(ligne(x)));
    $("pourInfoRepli").hidden = !pourInfo.length;
    $("pourInfoTitre").textContent = "Pour info (" + pourInfo.length + ")";
    pourInfo.forEach((x) => info.append(ligne(x)));
    return { problemes: problemes.length, enCours: enCoursListe.length, indisponible: false };
  }
  $("afaireSuite").addEventListener("click", () => {
    afaireDeplie = true;
    if (derniereLecture) rendreVerdict(derniereLecture, rendreAFaire(derniereLecture));
  });
  toucher($("toutRegler"), () => (aRegler.length ? aRegler.slice() : null), async (file) => {
    const b = $("toutRegler");
    b.disabled = true;
    let faits = 0, relance = false;
    const refus = [];
    for (let i = 0; i < file.length; i++) {
      b.textContent = "Réglage " + (i + 1) + " sur " + file.length + "…";
      try { await appeler(file[i]); faits++; if (file[i].action === "relancer") relance = true; } catch (e) { refus.push(e.message); }
    }
    b.disabled = false;
    // Après la relecture, qui efface le bandeau d'erreur en réussissant.
    await actualiser(true);
    if (relance) suivreRelance();
    if (faits) succes(faits === 1 ? "1 problème pris en main." : faits + " problèmes pris en main.");
    if (refus.length) erreur(refus.length + " refusé" + (refus.length > 1 ? "s" : "") + " : " + refus.join(" "));
  });

  // ─── La marche des utilisateurs (2026-11-04) ──────────────────────────────
  // Une marche par jour où quelqu'un est arrivé : tant que l'app est petite, chaque
  // marche est une vraie personne. Le nombre se pose dans le vide que laisse
  // l'escalier en haut à gauche ; le tout tient sur le premier écran du téléphone.
  const SVG = "http://www.w3.org/2000/svg";
  const dessin = (tag, attrs) => { const n = document.createElementNS(SVG, tag); Object.entries(attrs || {}).forEach(([k, v]) => n.setAttribute(k, String(v))); return n; };
  const jourMs = (j) => Date.parse(String(j) + "T00:00:00Z");
  const dateJour = (j, annee) => new Date(jourMs(j)).toLocaleDateString("fr-FR", { day: "numeric", month: "short", ...(annee ? { year: "numeric" } : {}), timeZone: "UTC" });
  let marche = [], marcheVue = null, marcheVeil = null;
  function dessinerMarche() {
    const zone = $("marche");
    while (zone.firstChild) zone.removeChild(zone.firstChild);
    $("marcheInfo").hidden = true;
    marcheVue = null;
    $("marcheAxe").hidden = !marche.length;
    if (!marche.length) return;
    const L = zone.clientWidth, H = zone.clientHeight;
    if (!L || !H) return;   // page cachée : l'observateur de taille la redessine au retour
    const haut = 10, droite = 7, bas = 1;
    const t0 = jourMs(marche[0].jour), t1 = Math.max(Date.now(), t0 + 864e5);
    const max = Math.max(1, marche[marche.length - 1].total);
    const x = (t) => ((t - t0) / (t1 - t0)) * (L - droite);
    const y = (v) => H - bas - (v / max) * (H - bas - haut);
    let trace = "M0 " + y(0).toFixed(1);
    marche.forEach((p) => { trace += " H" + x(jourMs(p.jour)).toFixed(1) + " V" + y(p.total).toFixed(1); });
    const finX = x(t1), finY = y(max);
    trace += " H" + finX.toFixed(1);
    const s = dessin("svg", { width: L, height: H, viewBox: "0 0 " + L + " " + H, "aria-hidden": "true" });
    s.append(
      dessin("line", { class: "marche-base", x1: 0, x2: L, y1: y(0) + 0.5, y2: y(0) + 0.5 }),
      dessin("path", { class: "marche-aire", d: trace + " V" + y(0).toFixed(1) + " H0 Z" }),
      dessin("path", { class: "marche-trait", d: trace }),
      dessin("circle", { class: "marche-bout", cx: finX, cy: finY, r: 4.5 }),
    );
    const repere = dessin("line", { class: "marche-repere", y1: 0, y2: H, visibility: "hidden" });
    const point = dessin("circle", { class: "marche-bout", r: 4.5, visibility: "hidden" });
    s.append(repere, point);
    zone.append(s);
    marcheVue = { x, y, repere, point, L };
  }
  function montrerPoint(i) {
    if (!marcheVue) return;
    const p = marche[i], X = marcheVue.x(jourMs(p.jour)), Y = marcheVue.y(p.total);
    const info = $("marcheInfo");
    while (info.firstChild) info.removeChild(info.firstChild);
    info.append(el("strong", null, p.total + (p.total > 1 ? " utilisateurs" : " utilisateur")), el("span", null, "le " + dateJour(p.jour) + " (+" + p.n + ")"));
    info.hidden = false;
    info.style.left = Math.max(0, Math.min(marcheVue.L - info.offsetWidth, X - info.offsetWidth / 2)) + "px";
    marcheVue.repere.setAttribute("x1", X); marcheVue.repere.setAttribute("x2", X); marcheVue.repere.setAttribute("visibility", "visible");
    marcheVue.point.setAttribute("cx", X); marcheVue.point.setAttribute("cy", Y); marcheVue.point.setAttribute("visibility", "visible");
    marcheI = i;
  }
  function cacherPoint() {
    $("marcheInfo").hidden = true;
    if (marcheVue) { marcheVue.repere.setAttribute("visibility", "hidden"); marcheVue.point.setAttribute("visibility", "hidden"); }
  }
  let marcheI = -1;
  function pointSous(e) {
    if (!marcheVue || !marche.length) return;
    const bord = $("marche").getBoundingClientRect(), px = e.clientX - bord.left;
    let meilleur = 0, ecart = Infinity;
    marche.forEach((p, i) => { const d = Math.abs(marcheVue.x(jourMs(p.jour)) - px); if (d < ecart) { ecart = d; meilleur = i; } });
    montrerPoint(meilleur);
  }
  $("marche").addEventListener("pointermove", pointSous);
  $("marche").addEventListener("pointerdown", (e) => {
    pointSous(e);
    // Au doigt, le relâcher ne doit pas tout effacer d'un coup : la valeur reste lisible 3 s.
    clearTimeout(marcheVeil);
    if (e.pointerType === "touch") marcheVeil = setTimeout(cacherPoint, 3000);
  });
  $("marche").addEventListener("pointerleave", (e) => { if (e.pointerType !== "touch") cacherPoint(); });
  $("marche").addEventListener("blur", cacherPoint);
  $("marche").addEventListener("keydown", (e) => {
    if (!marche.length || (e.key !== "ArrowLeft" && e.key !== "ArrowRight")) return;
    e.preventDefault();
    const pas = e.key === "ArrowLeft" ? -1 : 1;
    const depart = marcheI < 0 || marcheI >= marche.length ? marche.length : marcheI;
    montrerPoint(Math.max(0, Math.min(marche.length - 1, depart + pas)));
  });
  if (window.ResizeObserver) new ResizeObserver(() => dessinerMarche()).observe($("marche"));
  $("totalUtilisateurs").addEventListener("click", () => ouvrirInscrits());
  $("connectesJour").addEventListener("click", () => ouvrirConnectes());
  $("ouverturesJour").addEventListener("click", () => ouvrirOuvertures());

  function rendreCroissanceAccueil(d) {
    const act = d.activation, u = d.utilisateurs;
    const ins = act && act.inscrits && typeof act.inscrits.total === "number" ? act.inscrits : null;
    $("totalNombre").textContent = ins ? ins.total + (ins.tronque ? "+" : "") : "—";
    $("totalLibelle").textContent = ins && ins.total === 1 ? "utilisateur" : "utilisateurs";
    $("totalUtilisateurs").setAttribute("aria-label", (ins ? ins.total + (ins.tronque ? " au moins" : "") : "Nombre non lu :") + " utilisateurs, voir la liste");
    // Les connectés du jour (2026-11-26) : de 00 h à 00 h, heure de Paris. Non lu = « — », jamais 0.
    const cj = d.connectes && typeof d.connectes.total === "number" ? d.connectes : null;
    $("connectesNombre").textContent = cj ? cj.total + (cj.tronque ? "+" : "") : "—";
    $("connectesLibelle").textContent = cj && cj.total <= 1 ? "connecté aujourd'hui" : "connectés aujourd'hui";
    $("connectesJour").setAttribute("aria-label", (cj ? cj.total + (cj.tronque ? " au moins" : "") : "Nombre non lu :") + " connectés aujourd'hui depuis minuit, voir qui");
    // Toute ouverture de l'app aujourd'hui, avec ou sans compte (2026-11-27) : des APPAREILS distincts.
    const oj = d.ouvertures && typeof d.ouvertures.total === "number" ? d.ouvertures : null;
    $("ouverturesNombre").textContent = oj ? oj.total + (oj.tronque ? "+" : "") : "—";
    $("ouverturesLibelle").textContent = oj && oj.total <= 1 ? "a ouvert aujourd'hui" : "ont ouvert aujourd'hui";
    $("ouverturesJour").setAttribute("aria-label", (oj ? oj.total + (oj.tronque ? " au moins" : "") : "Nombre non lu :") + " appareils ont ouvert l'app aujourd'hui depuis minuit, avec ou sans compte, voir qui");
    // Les chiffres de la courbe d'abord : ils s'additionnent exactement au total.
    const semaine = ins && typeof ins.semaine === "number" ? ins.semaine : u ? u.inscritsSemaine : null;
    const avant = ins && typeof ins.semainePrec === "number" ? ins.semainePrec : u ? u.inscritsSemainePrec : null;
    const mois = ins && typeof ins.mois === "number" ? ins.mois : null;
    const combien = (n) => (n ? "+" + n : "aucun");
    $("evolutionSemaine").textContent = semaine == null ? "Évolution non lue." : semaine ? "+" + semaine + " cette semaine." : "Aucun nouveau cette semaine.";
    const contexte = [];
    if (avant != null) contexte.push(combien(avant) + " la semaine d'avant");
    if (mois != null) contexte.push(combien(mois) + " sur 30 jours");
    $("evolutionAvant").textContent = contexte.length ? contexte.join(", ").replace(/^./, (c) => c.toUpperCase()) + "." : "";
    marche = ins && Array.isArray(ins.courbe) ? ins.courbe : [];
    if (marche.length) {
      const annee = marche[0].jour.slice(0, 4) !== new Date().toISOString().slice(0, 4);
      $("marcheDebut").textContent = dateJour(marche[0].jour, annee);
      $("marche").setAttribute("aria-label", "De " + marche[0].total + " le " + dateJour(marche[0].jour, annee) + " à " + marche[marche.length - 1].total + " utilisateurs aujourd'hui.");
    }
    dessinerMarche();
    // Un palier franchi cette semaine (_shared/pilotage.js) : une bonne nouvelle, et ce qu'elle appelle.
    const zp = vider("palier");
    const palier = Array.isArray(d.aFaire) ? d.aFaire.find((x) => x && x.franchi) : null;
    zp.hidden = !palier;
    if (palier) zp.append(el("strong", null, palier.titre), el("span", null, palier.detail));
    // Qui est là, maintenant : trois chiffres, jamais un faux zéro.
    const m5 = (u && u.maintenant) || null, j24 = (u && u.aujourdhui) || null;
    const au = vider("audience");
    [[m5 ? m5.appareils : null, "en ligne"], [j24 ? j24.comptes : null, "actifs sur 24 h"], [j24 ? j24.appareils : null, "visiteurs sur 24 h"]].forEach(([v, l]) => {
      const b = el("div");
      b.append(el("dt", null, l), el("dd", null, v == null ? "—" : v));
      au.append(b);
    });
  }

  // ─── Seuils d'usage du lancement (2026-11-12, seuilsLancement) ────────────
  // Quatre chiffres de la ville suivie contre le seuil du pilote. Une partie non
  // lue le dit ; une fonction pas encore à jour ne montre rien.
  function rendreSeuils(d) {
    const z = vider("seuils");
    const s = d.seuils;
    if (s === undefined) { z.hidden = true; return; }
    z.hidden = false;
    z.append(el("h2", "seuils-titre", "Seuils du lancement" + (s && s.suivie ? " · " + s.suivie.ville : "")));
    if (!s) { z.append(el("p", "discret", "Non lus" + (erreursLecture.seuils ? " (" + erreursLecture.seuils + ")" : "") + ".")); return; }
    if (s.absente) { z.append(el("p", "discret", "L'activité par jour n'est pas encore en base (migration de croissance).")); return; }
    if (!s.suivie) {
      z.append(el("p", "discret", "Aucune rencontre sur 60 jours : la ville suivie sera celle des premières rencontres. "
        + (s.actifsTotal || 0) + " compte(s) actif(s) sur 7 jours, toutes villes."));
      return;
    }
    const g = el("div", "chiffres chiffres-petits seuils-grille");
    (s.indicateurs || []).forEach((i) => {
      const v = i.valeur == null ? null : i.valeur + (i.unite || "");
      g.append(chiffre(v, i.libelle, null, { texte: (i.tenuPilote ? "✓ " : "") + "seuil " + i.pilote + (i.unite || ""), classe: i.tenuPilote ? "bon" : "" }));
    });
    z.append(g);
    z.append(el("p", "discret", s.tenusPilote + " seuil(s) sur " + s.total + " tenus · "
      + s.aVenirTotal + " rencontre(s) à venir · " + (s.actifsTotal || 0) + " actif(s) sur 7 j, toutes villes · "
      + "organisateurs professionnels : pas encore mesurés."
      + (s.partiel ? " Lecture partielle : ces nombres sont des minimums." : "")));
    z.append(el("p", "discret", "Une offre ne s'ouvre qu'après " + (s.semainesObservation || 8)
      + " semaines d'observation, dont les 4 dernières au-dessus des seuils. Rencontre réelle : au moins 3 présents pointés au QR."));
  }

  function rendreChiffres(d) {
    const ch = vider("chiffres");
    const u = d.utilisateurs, er = d.erreurs, act = d.activation, t = d.tendances || {}, mel = d.miseEnLigne;
    const m5 = (u && u.maintenant) || null, j24 = (u && u.aujourdhui) || null;
    ch.append(
      chiffre(m5 ? m5.appareils : null, "en ligne maintenant", null, m5 ? { texte: m5.comptes + " compte(s) connecté(s)" } : null),
      chiffre(j24 ? j24.appareils : null, "visiteurs (24 h)", null, j24 ? { texte: j24.comptes + " compte(s) actif(s)" } : null),
      chiffre(u ? u.inscritsSemaine : null, "inscriptions (7 j)", null, ligneTendance(t.inscriptions, "7 j d'avant")),
      chiffre(er && er.total7 != null ? er.total7 : null, "erreurs (7 j)", er && er.total7 ? "orange" : null, ligneTendance(t.erreurs, "7 j d'avant")),
      chiffre(act && act.taux != null ? act.taux + " %" : null, "nouveaux comptes activés", act && act.taux != null && act.taux < 50 ? "orange" : null,
        act ? { texte: act.activesMures + " sur " + act.mures + " compte(s) de " + act.jours + " à " + act.cohorteJours + " j" } : null),
    );
    // Depuis la dernière mise en ligne : ce que la version servie a changé.
    if (mel && mel.etat === "ok") {
      const pire = mel.apres > mel.avant;
      ch.append(chiffre(mel.apres, "erreurs depuis la mise en ligne", pire ? "orange" : null,
        { texte: "mise en ligne " + ilYA(mel.le) + " · " + mel.avant + " sur les " + duree(mel.dureeMs) + " d'avant", classe: pire ? "mauvais" : mel.apres < mel.avant ? "bon" : "" }));
    } else if (mel && mel.etat === "en_cours") ch.append(chiffre("…", "mise en ligne en cours"));
    else if (mel && mel.etat === "failure") ch.append(chiffre("Échec", "dernière mise en ligne", "rouge"));
    else ch.append(chiffre(null, "erreurs depuis la mise en ligne", null, { texte: "date de mise en ligne inconnue" }));
  }

  // Les comptes créés, par leur NOM (2026-10-23) : le nom choisi dans l'app,
  // jamais l'e-mail (_shared/pilotage.js, comptesRecents). Écrit par la
  // personne : rendu en TEXTE. Accueil : les 3 derniers, nom et date ; « Utilisateurs » : tous, avec le détail.
  const ACCUEIL_COMPTES = 3;
  // Toucher une personne ouvre son profil dans l'app (2026-12-19) : le lien de
  // profil de l'app (`_ouvrirLienPartage`, app-06), dans un autre onglet pour que
  // le pilotage reste ouvert. Sans profil connu, la ligne reste du texte.
  const RE_COMPTE = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
  // Sur Android, un lien vers le même site ne QUITTE jamais Chrome, même quand l'app
  // est installée : on vise donc l'app par son paquet (`intent://`, le dernier
  // `#Intent;` fait foi). Sans l'app, Chrome suit l'adresse de repli, sur le site.
  function adresseProfil(uid) {
    const chemin = "/#user-" + uid;
    if (!/android/i.test(navigator.userAgent)) return chemin;
    return "intent://" + location.host + chemin + "#Intent;scheme=https;package=fr.passio.app;S.browser_fallback_url="
      + encodeURIComponent(location.origin + chemin) + ";end";
  }
  function zoneProfil(li, x) {
    if (typeof x.uid !== "string" || !RE_COMPTE.test(x.uid)) return li;
    const a = el("a", "compte-lien");
    a.href = adresseProfil(x.uid); a.rel = "noopener";
    // Vers l'app, pas d'onglet neuf : il resterait vide derrière elle.
    if (!a.href.startsWith("intent:")) a.target = "_blank";
    li.append(a);
    return a;
  }
  function listeComptes(liste, compacte) {
    const c = el("article", "carte");
    const ul = el("ul", "liste-comptes");
    liste.forEach((x) => {
      const li = el("li", "compte");
      const tete = el("div", "compte-tete");
      tete.append(x.nom ? el("span", "compte-nom", x.nom) : el("span", "compte-nom sans-nom", x.nomLu === false ? "Nom non lu" : "Profil pas encore rempli"));
      tete.append(el("span", "compte-quand", ilYA(x.cree)));
      const zone = zoneProfil(li, x);
      zone.append(tete);
      if (!compacte) {
        const det = el("p", "compte-detail");
        const morceaux = [];
        if (x.voie) morceaux.push(el("span", null, x.voie === "e-mail" ? "par e-mail" : "par " + x.voie));
        if (!x.confirme) morceaux.push(el("span", "orange", "e-mail pas encore confirmé"));
        if (x.actif === true) morceaux.push(el("span", "vert", "a fait un geste"));
        else if (x.actif === false) morceaux.push(el("span", null, "aucun geste pour l'instant"));
        morceaux.forEach((m, i) => { if (i) det.append(document.createTextNode(" · ")); det.append(m); });
        if (morceaux.length) zone.append(det);
      }
      ul.append(li);
    });
    c.append(ul);
    return c;
  }
  function boutonTousInscrits(c, total) {
    const b = el("button", "btn", typeof total === "number" ? "Voir les " + total + " utilisateurs" : "Voir tous les utilisateurs"); b.type = "button";
    b.addEventListener("click", ouvrirInscrits);
    actions(c).append(b);
    return b;
  }
  function rendreNouveauxComptes(d) {
    const acc = vider("nouveauxComptes"), tout = vider("comptesCrees");
    const act = d.activation;
    const total = act && act.inscrits && typeof act.inscrits.total === "number" ? act.inscrits.total : null;
    // Détails : un accès à la liste complète (elle se lit à la demande).
    const cd = carte("Tous les utilisateurs", total == null ? "" : String(total), "Par leur nom, les plus récents d'abord. Comptes de test et compte de l'éditeur exclus.", "");
    boutonTousInscrits(cd, total);
    tout.append(cd);
    if (!act) { nonLu("nouveauxComptes", "Derniers arrivés", "activation"); return; }
    if (!Array.isArray(act.nouveaux)) {
      acc.append(carte("Liste indisponible", "Non lu", "La fonction « pilotage » n'a pas rendu la liste des comptes : elle n'est sans doute pas encore à jour.", "gris"));
      return;
    }
    const l = act.nouveaux;
    if (!l.length) {
      const vide = carte("Aucun compte créé ces 30 derniers jours", "", "", "");
      if (total) boutonTousInscrits(vide, total);
      acc.append(vide);
      return;
    }
    const carteAccueil = listeComptes(l.slice(0, ACCUEIL_COMPTES), true);
    carteAccueil.prepend(el("p", "derniers-titre", "Derniers arrivés"));
    boutonTousInscrits(carteAccueil, total);
    acc.append(carteAccueil);
  }

  // ─── Tous les utilisateurs (2026-10-24) ───────────────────────────────────
  // Ouverts en touchant le nombre : une page de 100 à la fois, les plus récents
  // d'abord, lue À LA DEMANDE (action `inscrits`) — jamais à chaque relecture de
  // l'état. Même rendu que les derniers arrivés (le nom, jamais l'e-mail ; écrit
  // par la personne : rendu en TEXTE).
  let inscritsCharges = [], inscritsPage = 0, inscritsPages = 1, inscritsEnCours = false;
  function ouvrirInscrits() {
    inscritsCharges = []; inscritsPage = 0; inscritsPages = 1;
    aller("inscrits");
  }
  async function chargerInscrits() {
    if (inscritsEnCours) return;
    inscritsEnCours = true;
    const liste = $("inscritsListe"), suite = $("inscritsSuite");
    suite.disabled = true;
    if (!inscritsCharges.length) { vider("inscritsListe").append(carte("Chargement…", "", "", "")); $("inscritsResume").textContent = ""; }
    try {
      const r = await appeler({ action: "inscrits", page: inscritsPage + 1 });
      const lot = Array.isArray(r && r.comptes) ? r.comptes : [];
      inscritsCharges = inscritsCharges.concat(lot);
      inscritsPage = Number(r.page) || inscritsPage + 1;
      inscritsPages = Number(r.pages) || 1;
      vider("inscritsListe");
      if (!inscritsCharges.length) liste.append(carte("Aucun utilisateur pour l'instant", "", "", ""));
      else liste.append(listeComptes(inscritsCharges));
      const total = Number(r.total) || 0;
      $("inscritsResume").textContent = total + " utilisateur" + (total > 1 ? "s" : "") + (r.tronque ? " au moins" : "") + ", hors comptes de test et compte de l'éditeur"
        + (inscritsPages > 1 ? ". " + inscritsCharges.length + " affichés." : ".");
      suite.hidden = inscritsPage >= inscritsPages;
    } catch (e) {
      if (e.status === 401) { ecran("connexion"); return; }
      const c = carte("Liste impossible à lire", "Non lu", e.message, "gris");
      const b = el("button", "btn", "Réessayer"); b.type = "button";
      b.addEventListener("click", () => chargerInscrits());
      actions(c).append(b);
      if (!inscritsCharges.length) vider("inscritsListe");
      liste.append(c);
    } finally {
      inscritsEnCours = false; suite.disabled = false;
    }
  }
  $("inscritsSuite").addEventListener("click", () => chargerInscrits());

  // ─── Connectés aujourd'hui (2026-11-26) ───────────────────────────────────
  // Ouverts en touchant le second nombre : les comptes venus depuis minuit (heure
  // de Paris), le dernier venu d'abord, par leur NOM (jamais l'e-mail ; écrit par
  // la personne : rendu en TEXTE). Lus À LA DEMANDE (action `connectes`).
  const fmtHeure = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  function heureParis(v) { const t = Date.parse(String(v)); return Number.isFinite(t) ? fmtHeure.format(new Date(t)).replace(":", " h ") : "?"; }
  function listeConnectes(liste) {
    const c = el("article", "carte");
    const ul = el("ul", "liste-comptes");
    liste.forEach((x) => {
      const li = el("li", "compte");
      const tete = el("div", "compte-tete");
      tete.append(x.nom ? el("span", "compte-nom", x.nom) : el("span", "compte-nom sans-nom", x.nomLu === false ? "Nom non lu" : "Profil pas encore rempli"));
      tete.append(el("span", "compte-quand", "vu à " + heureParis(x.vu)));
      const zone = zoneProfil(li, x);
      zone.append(tete);
      const morceaux = [];
      if (x.cree) morceaux.push(el("span", null, "inscrit " + ilYA(x.cree)));
      if (x.voie) morceaux.push(el("span", null, x.voie === "e-mail" ? "par e-mail" : "par " + x.voie));
      if (!x.confirme) morceaux.push(el("span", "orange", "e-mail pas encore confirmé"));
      if (morceaux.length) {
        const det = el("p", "compte-detail");
        morceaux.forEach((m, i) => { if (i) det.append(document.createTextNode(" · ")); det.append(m); });
        zone.append(det);
      }
      ul.append(li);
    });
    c.append(ul);
    return c;
  }
  let connectesCharges = [], connectesPage = 0, connectesPages = 1, connectesEnCours = false;
  function ouvrirConnectes() {
    connectesCharges = []; connectesPage = 0; connectesPages = 1;
    aller("connectes");
  }
  async function chargerConnectes() {
    if (connectesEnCours) return;
    connectesEnCours = true;
    const liste = $("connectesListe"), suite = $("connectesSuite");
    suite.disabled = true;
    if (!connectesCharges.length) { vider("connectesListe").append(carte("Chargement…", "", "", "")); $("connectesResume").textContent = ""; }
    try {
      const r = await appeler({ action: "connectes", page: connectesPage + 1 });
      const lot = Array.isArray(r && r.comptes) ? r.comptes : [];
      connectesCharges = connectesCharges.concat(lot);
      connectesPage = Number(r.page) || connectesPage + 1;
      connectesPages = Number(r.pages) || 1;
      vider("connectesListe");
      if (!connectesCharges.length) liste.append(carte("Personne depuis minuit", "", "", ""));
      else liste.append(listeConnectes(connectesCharges));
      const total = Number(r.total) || 0;
      $("connectesResume").textContent = total + " compte" + (total > 1 ? "s" : "") + (r.tronque ? " au moins" : "")
        + " venu" + (total > 1 ? "s" : "") + " depuis minuit (heure de Paris), le dernier venu d'abord. Remis à zéro chaque nuit. Hors comptes de test et compte de l'éditeur"
        + (connectesPages > 1 ? ". " + connectesCharges.length + " affichés." : ".");
      suite.hidden = connectesPage >= connectesPages;
    } catch (e) {
      if (e.status === 401) { ecran("connexion"); return; }
      const c = carte("Liste impossible à lire", "Non lu", e.message, "gris");
      const b = el("button", "btn", "Réessayer"); b.type = "button";
      b.addEventListener("click", () => chargerConnectes());
      actions(c).append(b);
      if (!connectesCharges.length) vider("connectesListe");
      liste.append(c);
    } finally {
      connectesEnCours = false; suite.disabled = false;
    }
  }
  $("connectesSuite").addEventListener("click", () => chargerConnectes());

  // ─── Ouvertures aujourd'hui (2026-11-27) ──────────────────────────────────
  // Ouvertes en touchant le 3ᵉ nombre : chaque appareil qui a ouvert l'app depuis
  // minuit (heure de Paris), avec ou sans compte, le dernier venu d'abord. Le NOM
  // du compte quand il y en a un (écrit par la personne : rendu en TEXTE), sinon
  // « Sans compte » ; l'appareil, la ville, la source d'arrivée et le nombre d'ouvertures.
  const SOURCES = { direct: "lien direct ou appli", lien: "lien partagé", ig: "Instagram", instagram: "Instagram", facebook: "Facebook", tiktok: "TikTok",
    google: "Google", whatsapp: "WhatsApp", x: "X", linkedin: "LinkedIn", snapchat: "Snapchat", youtube: "YouTube", reddit: "Reddit", autre: "un autre site" };
  // Une ligne regroupe un appareil sur la journée. Les signaux reçus peuvent
  // venir de plusieurs onglets et ne prouvent pas la présence d'une personne.
  function detailsOuverture(x) {
    const fiche = el("details", "visite-fiche");
    fiche.append(el("summary", null, "Détails de l’activité"));
    const grille = el("dl", "visite-mesures");
    function mesure(titre, valeur) {
      const groupe = el("div");
      groupe.append(el("dt", null, titre), el("dd", null, valeur));
      grille.append(groupe);
    }
    if (x.compte) {
      fiche.append(el("p", "visite-titre", "Compte PASSIO"));
      const profil = x.profil;
      const infos = [];
      if (profil) {
        const date = Date.parse(profil.inscritLe);
        if (Number.isFinite(date)) infos.push("Inscription le " + new Date(date).toLocaleDateString("fr-FR", { timeZone: "Europe/Paris", dateStyle: "long" }));
        if (profil.visibilite === "public" || profil.visibilite === "prive") infos.push(profil.visibilite === "public" ? "Profil public" : "Profil privé");
        if (Array.isArray(profil.passions) && profil.passions.length) infos.push("Passions affichées : " + profil.passions.join(", "));
      }
      fiche.append(el("p", null, infos.length ? infos.join(" · ") : "Informations de profil indisponibles."));
    } else {
      fiche.append(el("p", null, "Aucun profil PASSIO associé à cette visite."));
    }
    fiche.append(el("p", "visite-titre", "Activité de l’appareil aujourd’hui"));
    mesure("Première présence relevée", heureParis(x.premier));
    mesure("Dernière présence relevée", heureParis(x.vu));
    if (x.lieu) mesure("Lieu approximatif du réseau", x.lieu);
    fiche.append(grille);
    const d = x.detail;
    if (!d) {
      fiche.append(el("p", null, "Les mesures d’activité sont indisponibles pour cet appareil."));
      return fiche;
    }
    if (d.partiel) fiche.append(el("p", "visite-limite", "Lecture partielle. Les nombres portent sur les signaux disponibles."));
    const sec = d.presenceSec;
    const temps = !Number.isFinite(sec) || sec < 0 ? "Indéterminé" : sec < 60 ? sec + " s"
      : sec < 3600 ? Math.floor(sec / 60) + " min " + (sec % 60) + " s"
      : Math.floor(sec / 3600) + " h " + Math.floor(sec % 3600 / 60) + " min";
    mesure("Temps à l’écran estimé", temps);
    if (d.navigateur) mesure("Navigateur", d.navigateur);
    if (d.mode === "web" || d.mode === "pwa") mesure("Mode d’affichage", d.mode === "pwa" ? "Mode application" : "Navigateur web");
    if (d.reseau) mesure("Débit réseau estimé", "Équivalent " + d.reseau);
    for (const [titre, valeur] of [["Sessions observées", d.sessions], ["Vues d’écran", d.vues], ["Clics enregistrés", d.clics], ["Erreurs relevées", d.erreurs]]) {
      if (Number.isInteger(valeur) && valeur >= 0) mesure(titre, valeur);
    }
    if (Array.isArray(d.ecrans) && d.ecrans.length) {
      const parcours = el("ul", "visite-parcours");
      d.ecrans.forEach((nom) => parcours.append(el("li", null, nom)));
      fiche.append(el("p", "visite-titre", "Écrans observés"), parcours);
    }
    return fiche;
  }
  function listeOuvertures(liste) {
    const c = el("article", "carte");
    const ul = el("ul", "liste-comptes");
    liste.forEach((x) => {
      const li = el("li", "compte");
      const tete = el("div", "compte-tete");
      if (!x.compte) tete.append(el("span", "compte-nom sans-nom", "Sans compte"));
      else tete.append(x.nom ? el("span", "compte-nom", x.nom) : el("span", "compte-nom sans-nom", x.nomLu === false ? "Nom non lu" : "Compte, profil pas encore rempli"));
      tete.append(el("span", "compte-quand", "vu à " + heureParis(x.vu)));
      const zone = zoneProfil(li, x);
      zone.append(tete);
      const n = Number(x.ouvertures) || 0;
      const morceaux = [el("span", null, n ? n + " ouverture" + (n > 1 ? "s" : "") + (n > 1 ? ", la première à " + heureParis(x.premier) : "") : "app déjà ouverte avant minuit")];
      if (x.plateforme) morceaux.push(el("span", null, x.plateforme === "autre" ? "autre appareil" : x.plateforme));
      // La ville approximative de la connexion (2026-12-01) : texte, jamais du HTML.
      if (typeof x.lieu === "string" && x.lieu) morceaux.push(el("span", "compte-lieu", "📍 " + x.lieu));
      if (x.source) morceaux.push(el("span", null, "venu par " + (Object.hasOwn(SOURCES, x.source) ? SOURCES[x.source] : x.source)));
      const det = el("p", "compte-detail");
      morceaux.forEach((m, i) => { if (i) det.append(document.createTextNode(" · ")); det.append(m); });
      zone.append(det);
      li.append(detailsOuverture(x));
      ul.append(li);
    });
    c.append(ul);
    return c;
  }
  let ouverturesChargees = [], ouverturesPage = 0, ouverturesPages = 1, ouverturesEnCours = false;
  function ouvrirOuvertures() {
    ouverturesChargees = []; ouverturesPage = 0; ouverturesPages = 1;
    aller("ouvertures");
  }
  async function chargerOuvertures(depuisDebut = false) {
    if (ouverturesEnCours) return;
    ouverturesEnCours = true;
    const liste = $("ouverturesListe"), suite = $("ouverturesSuite");
    suite.disabled = true;
    if (!ouverturesChargees.length) { vider("ouverturesListe").append(carte("Chargement…", "", "", "")); $("ouverturesResume").textContent = ""; }
    try {
      const r = await appeler({ action: "ouvertures", page: depuisDebut ? 1 : ouverturesPage + 1 });
      const lot = Array.isArray(r && r.appareils) ? r.appareils : [];
      ouverturesChargees = depuisDebut ? lot : ouverturesChargees.concat(lot);
      ouverturesPage = Number(r.page) || (depuisDebut ? 1 : ouverturesPage + 1);
      ouverturesPages = Number(r.pages) || 1;
      vider("ouverturesListe");
      if (!ouverturesChargees.length) liste.append(carte("Personne depuis minuit", "", "", ""));
      else liste.append(listeOuvertures(ouverturesChargees));
      const total = Number(r.total) || 0, avec = Number(r.avecCompte) || 0, nb = Number(r.ouvertures) || 0;
      $("ouverturesResume").textContent = total + " appareil" + (total > 1 ? "s" : "") + (r.tronque ? " au moins" : "")
        + " depuis minuit (heure de Paris) : " + avec + " avec un compte, " + (total - avec) + " sans compte, "
        + nb + " ouverture" + (nb > 1 ? "s" : "") + " en tout. Le dernier venu d'abord, remis à zéro chaque nuit. Les robots, émulations, appareils de l'équipe et comptes de test reconnus sont exclus"
        + (ouverturesPages > 1 ? ". " + ouverturesChargees.length + " affichés." : ".");
      suite.hidden = ouverturesPage >= ouverturesPages;
    } catch (e) {
      if (e.status === 401) { ecran("connexion"); return; }
      const c = carte("Liste impossible à lire", "Non lu", e.message, "gris");
      const b = el("button", "btn", "Réessayer"); b.type = "button";
      b.addEventListener("click", () => chargerOuvertures(depuisDebut));
      actions(c).append(b);
      if (!ouverturesChargees.length) vider("ouverturesListe");
      liste.append(c);
    } finally {
      ouverturesEnCours = false; suite.disabled = false;
    }
  }
  $("ouverturesSuite").addEventListener("click", () => chargerOuvertures());

  function rendreSite(d) {
    const dispo = d.disponibilite;
    const si = vider("site");
    if (!dispo) { nonLu("site", "Disponibilité", "disponibilite"); return; }
    si.append(dispo.repond
      ? carte("Le site répond", "En ligne", dispo.depuis ? "sans interruption depuis " + ilYA(dispo.depuis).replace("il y a ", "") : "vérifié à l'instant", "vert")
      : carte("Le site ne répond pas", "Hors ligne", dispo.depuis ? "depuis " + ilYA(dispo.depuis).replace("il y a ", "") : "à l'instant", "rouge"));
  }

  function rendreErreurs(d) {
    const er = vider("erreurs");
    const e7 = d.erreurs;
    graphe("grapheErreurs", e7 && e7.serie);
    if (!e7) { nonLu("erreurs", "Erreurs"); return; }
    if (!e7.details || !e7.details.length) er.append(carte("Aucune erreur sur 7 jours", "OK", "", "vert"));
    (e7.details || []).forEach((x) => {
      const recent = x.dernier && Date.now() - Date.parse(x.dernier) < 864e5;
      const c = carte(x.message, x.n + " fois", x.comptes + " compte(s) · dernière " + ilYA(x.dernier), recent ? (x.n >= 10 ? "rouge" : "orange") : "gris");
      const det = el("details", "repli");
      det.append(el("summary", null, "Détails"));
      det.append(el("p", null, "Première fois : " + ilYA(x.premier)));
      if (x.plateformes && x.plateformes.length) det.append(el("p", null, "Appareils : " + x.plateformes.map((p) => p.nom + " (" + p.n + ")").join(", ")));
      if (x.pages && x.pages.length) det.append(el("p", null, "Pages : " + x.pages.map((p) => p.nom + " (" + p.n + ")").join(", ")));
      det.append(el("p", null, "Sur 7 jours :"));
      det.append(miniGraphe(x.serie));
      c.append(det);
      er.append(c);
    });
    if (e7.detailsPartiels) er.append(el("p", "discret", "Détails calculés sur les 1 000 erreurs les plus récentes ; les totaux, eux, sont comptés en base."));
  }

  function rendreUtilisateurs(d) {
    const u = d.utilisateurs;
    const m = vider("maintenant"), co = vider("comptes");
    if (!u) { nonLu("maintenant", "Utilisateurs", "utilisateurs"); graphe("grapheInscriptions", []); }
    else {
      // Chaque fenêtre est mesurée à part (2026-10-13) : une passe de 24 h qui
      // échoue à l'échelle est dite « non mesurée », sans emporter le reste.
      const m5 = u.maintenant || {}, j24 = u.aujourdhui || {};
      m.append(chiffre(u.maintenant ? m5.comptes : null, "comptes connectés"), chiffre(u.maintenant ? m5.appareils : null, "appareils"),
        chiffre(u.aujourdhui ? j24.comptes : null, "comptes actifs 24 h"), chiffre(u.aujourdhui ? j24.appareils : null, "appareils 24 h"));
      // Public seulement depuis le 2026-10-05 : les écartés sont dits, pas tus.
      if (typeof j24.horsPublic === "number") m.append(chiffre(j24.horsPublic, "robots / équipe 24 h (non comptés)"));
      const ins = d.activation && d.activation.inscrits && typeof d.activation.inscrits.total === "number" ? d.activation.inscrits : null;
      co.append(chiffre(u.inscritsJour, "aujourd'hui"), chiffre(u.inscritsSemaine, "7 jours"), chiffre(ins ? ins.total + (ins.tronque ? "+" : "") : null, "inscrits au total"));
      graphe("grapheInscriptions", u.serieInscriptions);
    }
    // Activation (2026-10-06) : le taux ne compte que les comptes qui ont eu
    // leurs 7 jours entiers ; les plus jeunes sont « en cours », pas des échecs.
    const ac = vider("activation"), ap = $("activationPremiers"), act = d.activation, en = vider("entonnoir");
    ap.hidden = true;
    if (!act) { nonLu("activation", "Activation"); return; }
    ac.append(chiffre(act.taux == null ? null : act.taux + " %", "activés en " + act.jours + " j", act.taux != null && act.taux < 50 ? "orange" : ""),
      chiffre(act.activesMures + " / " + act.mures, "comptes de " + act.jours + " à " + act.cohorteJours + " j"),
      chiffre(act.enCours, "de moins de " + act.jours + " j" + (act.enCoursActives ? " (dont " + act.enCoursActives + " déjà actif" + (act.enCoursActives > 1 ? "s" : "") + ")" : "")));
    const premiers = Object.entries(act.premiers || {}).sort((x, y) => y[1] - x[1]).map(([g, n]) => g + " " + n).join(" · ");
    if (premiers) { ap.textContent = "Premier geste des comptes activés : " + premiers; ap.hidden = false; }
    // L'entonnoir (2026-10-23) : créés → e-mail confirmé → actifs. Sur un
    // échantillon (au-delà de 1 500 comptes), les étages ne se comparent plus.
    if (typeof act.crees === "number" && !act.echantillon) {
      const actifs = (Number(act.activesMures) || 0) + (Number(act.enCoursActives) || 0);
      const c = carte("Entonnoir des " + act.cohorteJours + " derniers jours", "", "", "");
      const l = el("div", "chiffres chiffres-petits");
      l.append(chiffre(act.crees, "comptes créés"), chiffre(act.cohorte, "e-mail confirmé"), chiffre(actifs, "ont fait un geste"));
      c.append(l);
      if (act.crees > act.cohorte) c.append(el("p", null, (act.crees - act.cohorte) + " compte(s) n'ont jamais confirmé leur e-mail."));
      en.append(c);
    }
  }

  function rendreMachines(d) {
    const gh = d.github;
    const pa = vider("pause"), ru = vider("runs");
    if (!gh) { nonLu("runs", "GitHub (Sentinelle, veille, mises en ligne)", "github"); }
    else {
      const c = gh.pause ? carte("Sentinelle en pause", "Pause", "Elle n'ouvre plus d'enquête.", "orange") : carte("Sentinelle active", "OK", "Elle surveille les erreurs et répare.", "vert");
      if (gestesGithub) bouton(c, gh.pause ? "Reprendre" : "Mettre en pause", { action: gh.pause ? "reprendre" : "pause" });
      pa.append(c);
      const NOMS = { sentinelle: "Sentinelle", veille: "Veille de production", deploy: "Mise en ligne (déploiement)" };
      Object.keys(NOMS).forEach((k) => {
        const r = gh.runs && gh.runs[k];
        if (!r) { ru.append(carte(NOMS[k], "Inconnu", "", "gris")); return; }
        const [mot, coul] = r.etat !== "completed" ? ["En cours", "orange"] : r.conclusion === "success" ? ["OK", "vert"] : r.conclusion === "failure" ? ["Échec", "rouge"] : [r.conclusion || "?", "gris"];
        const c2 = carte(NOMS[k], mot, "dernière exécution " + ilYA(r.le), coul); lien(c2, r.url, "Voir l'exécution"); ru.append(c2);
      });
      if (gh.luLe) ru.append(el("p", "discret", "GitHub lu " + ilYA(gh.luLe) + "."));
    }
    const rl = vider("relances");
    if (!d.relancesPossibles || !d.relancesPossibles.length) rl.append(carte("Gestes indisponibles", "", "Pour agir depuis le téléphone (relancer, fusionner, fermer, pause), pose le secret PILOTAGE_GITHUB_TOKEN sur la fonction « pilotage ». La Sentinelle tourne quand même toute seule.", "gris"));
    (d.relancesPossibles || []).forEach((x) => { const c = carte(x.libelle, "", ""); bouton(c, "Lancer maintenant", { action: "relancer", cible: x.cle }); rl.append(c); });
  }

  // ─── Parcours critiques (2026-11-06) ──────────────────────────────────────
  // Chaque contrat d'action (_shared/contrats-actions.js) avec son dénominateur,
  // sa fenêtre et sa fraîcheur. L'état affiché est celui de la DERNIÈRE HEURE
  // quand elle est en panne ou dégradée (c'est elle qui juge le voyant), sinon
  // celui de la journée. Gris = trop peu pour conclure : jamais un vert par défaut.
  const ETATS_PARCOURS = { panne: ["En panne", "rouge"], degrade: ["Dégradé", "orange"], sain: ["OK", "vert"], insuffisant: ["Trop peu", "gris"], non_observe: ["Pas vu", "gris"] };
  const RANG_PARCOURS = { panne: 0, degrade: 1, sain: 2, insuffisant: 3, non_observe: 4 };
  function rendreParcours(d) {
    const z = vider("parcours"), cv = vider("couverture");
    const p = d.parcours;
    if (!p) { nonLu("parcours", "Parcours critiques", "parcours"); return; }
    if (Array.isArray(p.contratsInvalides) && p.contratsInvalides.length) { z.append(carte("Contrats d'action invalides", "Non jugé", p.contratsInvalides.join(" · "), "orange")); return; }
    const recent = new Map(((p.recent && p.recent.parcours) || []).map((x) => [x.id, x]));
    const etatDe = (x) => { const r = recent.get(x.id); return r && (r.etat === "panne" || r.etat === "degrade") ? r.etat : x.etat; };
    const liste = (Array.isArray(p.parcours) ? p.parcours : []).slice()
      .sort((a, b) => (RANG_PARCOURS[etatDe(a)] - RANG_PARCOURS[etatDe(b)]) || ((a.criticite === "critique" ? 0 : 1) - (b.criticite === "critique" ? 0 : 1)));
    for (const x of liste) {
      const etat = etatDe(x), r = recent.get(x.id);
      const [mot, coul] = ETATS_PARCOURS[etat] || ["?", "gris"];
      const morceaux = [];
      if (x.juges) morceaux.push(x.reussis + " réussie(s) sur " + x.juges + " jugée(s) en 24 h (" + String(x.tauxSucces).replace(".", ",") + " %)");
      else morceaux.push(x.tentes ? x.tentes + " action(s) en 24 h, aucune encore jugée" : "aucune action en 24 h");
      if (x.refuses) morceaux.push(x.refuses + " refus de règle (complet, annulée…)");
      if (x.attente) morceaux.push(x.attente + " en file locale");
      if (x.reseau) morceaux.push(x.reseau + " coupure(s) réseau de l'appareil");
      if (x.anonymes) morceaux.push(x.anonymes + " sans compte (non comptées)");
      if (x.inconnus) morceaux.push(x.inconnus + " sans verdict");
      if (x.p95Ms != null) morceaux.push("p95 " + Math.round(x.p95Ms) + " ms pour " + x.objectifP95Ms + " ms visés (" + x.mesures + " mesures)");
      const c = carte(x.libelle + (x.criticite === "critique" ? " ★" : ""), mot, morceaux.join(" · "), coul);
      if (r && r !== x && (r.etat === "panne" || r.etat === "degrade")) c.append(el("p", "discret", "Dernière heure : " + ((r.raisons && r.raisons[0]) || "")));
      else if (etat !== "sain" && x.raisons && x.raisons[0]) c.append(el("p", "discret", x.raisons[0]));
      if (Array.isArray(x.codes) && x.codes.length) c.append(el("p", "discret", "Codes des échecs : " + x.codes.map((k) => k.code + " ×" + k.n).join(", ")));
      if (x.dernier) c.append(el("p", "discret", "dernière action " + ilYA(x.dernier)));
      z.append(c);
    }
    const notes = [];
    if (p.tronque) notes.push("Lecture partielle : les étapes les plus récentes seulement.");
    if (p.orphelins) notes.push(p.orphelins + " fin(s) sans début dans la fenêtre (non jugées).");
    if (p.horsContrat) notes.push(p.horsContrat + " action(s) hors contrat (ancienne version de l'app).");
    if (notes.length) z.append(el("p", "discret", notes.join(" ")));
    const co = p.couverture;
    if (co) {
      const manque = Array.isArray(co.nonInstrumentes) ? co.nonInstrumentes : [];
      const c = carte("Couverture de la surveillance", manque.length ? "Partielle" : "Complète",
        co.sousContrat + " parcours sous contrat (" + co.critiques + " critiques), " + co.observes + " vu(s) en 24 h, " + co.jugeables + " jugeable(s). " + manque.length + " recensé(s) mais pas encore instrumenté(s) :", manque.length ? "orange" : "vert");
      manque.forEach((m) => c.append(el("p", "discret", "• " + m.libelle + " — vu seulement par : " + m.vuPar)));
      cv.append(c);
    }
  }

  // ─── La veille et la politique (2026-11-06) ───────────────────────────────
  // Le battement : la preuve que la veille de 5 min est allée au bout, et ce
  // qu'elle a décidé. La politique : ce que les machines font seules, et ce
  // qu'elles ne feront jamais.
  const ETATS_BATTEMENT = { vivant: ["Elle tourne", "vert"], incomplet: ["Incomplète", "orange"], arrete: ["Arrêtée", "rouge"], jamais: ["Aucun battement", "orange"] };
  function rendreVeille(d) {
    const b = d.battement;
    if (!b) nonLu("veilleBattement", "Veille du pilotage", "battement");
    else {
      const z = vider("veilleBattement");
      const [mot, coul] = ETATS_BATTEMENT[b.etat] || ["?", "gris"];
      const reg = b.battements24h != null ? b.battements24h + "/" + b.attendus24h + " battements en 24 h" : "";
      const c = carte("Veille du pilotage (Supabase, toutes les 5 min)", mot, [(b.raisons || [])[0] || "", reg].filter(Boolean).join(" · "), coul);
      if (b.le) c.append(el("p", "discret", "dernier battement " + ilYA(b.le) + (b.revision ? " · révision " + b.revision : "")));
      const g = b.gestes && typeof b.gestes === "object" ? Object.entries(b.gestes) : [];
      if (g.length) c.append(el("p", "discret", "Décisions : " + g.map(([k, v]) => k + " → " + v).join(" · ")));
      z.append(c);
    }
    // Les seuils du voyant (2026-11-21, T3) : des phrases que la fonction compose (resumeEchelle), en TEXTE.
    // Champ absent (fonction pas encore à jour) : rien n'est affiché ni inventé.
    if (d.echelle && Array.isArray(d.echelle.phrases)) {
      const ze = $("veilleBattement");
      d.echelle.phrases.slice(0, 4).forEach((t) => ze.append(el("p", "discret", String(t))));
    }
    const zp = vider("politique");
    const p = d.politique;
    if (!p) return;
    const circuits = p.circuits || {};
    const c = carte("Politique d'automatisation v" + p.version, !p.valide ? "Invalide" : p.mode === "applique" ? "Appliquée" : "Observation",
      (p.autonomes || 0) + " geste(s) faits seuls, bornés et vérifiés · " + (p.sensibles || 0) + " geste(s) sensibles jamais autonomes.", p.valide ? "vert" : "rouge");
    const seuls = [...(circuits.A || []), ...(circuits.B || [])].map((x) => x.libelle);
    if (seuls.length) c.append(el("p", "discret", "Faits seuls : " + seuls.join(" · ")));
    if ((circuits.C || []).length) c.append(el("p", "discret", "Jamais seuls : " + circuits.C.map((x) => x.libelle).join(" · ")));
    if (!p.valide && Array.isArray(p.erreurs) && p.erreurs.length) c.append(el("p", "discret", p.erreurs.join(" · ")));
    if (p.pause) c.append(el("p", "discret", "Pause : " + p.pause));
    zp.append(c);
  }

  function rendreCapacite(d) {
    const ja = vider("jauges");
    if (!d.capacite) { nonLu("jauges", "Capacité", "capacite"); return; }
    (d.capacite.jauges || []).forEach((j) => {
      // Aucun payload « emails » actuel ou ancien ne prouve un solde SMTP.
      if (j.cle === "emails") {
        const c = carte("E-mails SMTP", "Non mesuré", "Le quota et le solde SMTP ne sont pas lus automatiquement.", "gris");
        const a = lienReglage({ libelle: "Vérifier sur Brevo", ouvrir: "https://app.brevo.com/" }, "btn");
        if (a) actions(c).append(a);
        ja.append(c);
        return;
      }
      const val = j.unite === "octets" ? taille(j.valeur) + " sur " + taille(j.plafond) : (j.valeur == null ? "—" : j.valeur) + " sur " + j.plafond;
      const c = carte(j.libelle, j.pct == null ? "Non mesuré" : String(j.pct).replace(".", ",") + " %", val + (j.estimation ? " (estimation)" : ""), j.couleur);
      const bar = el("div", "jauge " + j.couleur); const f = el("span"); f.style.width = Math.min(100, j.pct || 0) + "%"; bar.append(f); c.append(bar);
      // Le geste à faire et son prix (2026-11-01), dit dès l'orange.
      if (j.geste && (j.couleur === "orange" || j.couleur === "rouge")) c.append(el("p", "geste", "À faire : " + j.geste + (j.prix ? " (~" + j.prix + " €/mois)" : "")));
      ja.append(c);
    });
    const co = vider("cout"), cout = d.capacite.cout;
    // Une ancienne facture incluait le geste payant de sa fausse jauge SMTP.
    // Seuls nos deux libellés SMTP connus : un libellé reçu ne désigne pas une autre dépense.
    const smtp = new Set(["E-mails d'inscription (24 h)", "E-mails SMTP"]);
    const lignes = cout && Array.isArray(cout.lignes) ? cout.lignes.filter((l) => !l || !l.aPrevoir || !smtp.has(l.libelle)) : null;
    if (cout && typeof cout.actuel === "number" && Number.isFinite(cout.actuel) && cout.actuel >= 0 && lignes
      && lignes.every((l) => l && typeof l.libelle === "string" && typeof l.prix === "number" && Number.isFinite(l.prix) && l.prix >= 0)) {
      const aPrevoir = lignes.filter((l) => l.aPrevoir).reduce((total, l) => total + l.prix, 0);
      const c = carte("Par mois aujourd'hui", "~" + cout.actuel + " €", (aPrevoir ? "À prévoir si tu fais les gestes des jauges orange : ~" + aPrevoir + " € de plus par mois." : "Aucun supplément chiffré pour les jauges mesurées.") + " Le quota SMTP reste à vérifier sur Brevo.", aPrevoir ? "orange" : "vert");
      const ul = el("ul", "liste-cout");
      lignes.forEach((l) => ul.append(el("li", l.aPrevoir ? "a-prevoir" : null, l.libelle + " : " + (l.prix ? "~" + l.prix + " €" : "gratuit") + (l.aPrevoir ? " (à prévoir)" : ""))));
      c.append(ul, el("p", "discret", "Estimation : relis les tarifs sur la page Pricing de chaque service le jour du geste."));
      co.append(c);
    } else co.append(carte("Coût", "Non lu", "La facture est absente ou illisible : aucun supplément fiable ne peut être affiché.", "gris"));
    if (!d.capacite.mesuresServeur) ja.append(el("p", "discret", "Base et stockage : la migration « pilotage_veille » n'est pas encore appliquée."));
    if (d.capacite.connexionsTronquees) ja.append(el("p", "discret", "Connexions : borne basse (lecture tronquée à 1 000 lignes) tant que la fonction « pilotage_audience » n'est pas en base."));
    // La table de télémétrie (2026-11-21) : tant que la migration des classes n'est pas en base, la jauge est un
    // compte exact et RIEN ne déleste la table — l'écran nomme le fichier, au lieu de laisser croire à une protection.
    if (d.remplissage && d.remplissage.migration) ja.append(el("p", "discret", "Table de télémétrie : compte exact ; la protection par classe et la purge courte attendent la migration « " + d.remplissage.migration + " » (npm run migration:appliquer)."));
    ja.append(el("p", "discret", "La bande passante (egress) ne se lit que sur la page Usage de Supabase."));
  }

  // ─── Croissance (2026-11-01) ──────────────────────────────────────────────
  // Rendu de `_shared/croissance.js` (croissance()) : sources, liens partagés,
  // actifs par jour, rétention par cohorte. Des chiffres agrégés en base, aucun
  // nom ; les valeurs des sources sont réduites à [a-z0-9_.-] côté serveur.
  const pctTexte = (v) => (v == null ? "…" : v + " %");
  // Mois par mois : la même courbe que la marche de l'accueil, en tableau.
  function rendreMois() {
    const zone = vider("croissanceMois");
    if (!marche.length) { zone.append(carte("Pas encore de courbe", "", "Elle apparaît dès que la fonction « pilotage » est à jour.", "")); return; }
    const mois = new Map();
    marche.forEach((p) => { const k = p.jour.slice(0, 7); const m = mois.get(k) || { n: 0, total: 0 }; m.n += p.n; m.total = p.total; mois.set(k, m); });
    const c = el("article", "carte");
    const t = el("table", "tableau-retention");
    const tete = el("tr");
    ["Mois", "Nouveaux", "Total"].forEach((x) => tete.append(el("th", null, x)));
    t.append(tete);
    [...mois.entries()].reverse().slice(0, 24).forEach(([k, m]) => {
      const r = el("tr");
      r.append(el("td", null, new Date(k + "-15T00:00:00Z").toLocaleDateString("fr-FR", { month: "long", year: "numeric", timeZone: "UTC" })), el("td", null, "+" + m.n), el("td", null, m.total));
      t.append(r);
    });
    c.append(t);
    zone.append(c);
  }
  // Entonnoir d'inscription (2026-12-01) : `entonnoir()` de _shared/croissance.js.
  // Champ absent (fonction pas encore redéployée) : rien n'est inventé.
  function rendreEntonnoir(e) {
    const z = vider("croissanceEntonnoir");
    if (!e) { z.append(carte("Pas encore lu", "", "La fonction « pilotage » n'est pas encore à jour.", "gris")); return; }
    if (e.vide) { z.append(carte("Pas encore de mesure", "", "Les étapes apparaissent à la première heure pleine après la migration « migration_croissance_entonnoir_2026-12-01.sql ».", "gris")); return; }
    const etapes = Array.isArray(e.etapes) ? e.etapes : [];
    // Le maillon faible est choisi par entonnoir() (étapes obligatoires seules, jamais au-delà de 100 %).
    const faible = etapes.find((x) => x.mesure === e.faible) || null;
    const c = el("article", "carte");
    const t = el("table", "tableau-retention");
    const tete = el("tr");
    ["Étape", "Appareils", "Passage"].forEach((x) => tete.append(el("th", null, x)));
    t.append(tete);
    etapes.forEach((x) => {
      const r = el("tr", faible && x.mesure === faible.mesure ? "maillon-faible" : null);
      r.append(el("td", null, x.libelle), el("td", null, String(x.n)), el("td", null, x.passage == null ? "—" : x.passage + " %"));
      t.append(r);
    });
    c.append(t);
    if (faible) c.append(el("p", "geste", "Plus fort décrochage : « " + faible.libelle + " » (" + faible.passage + " % depuis l'étape d'avant)."));
    const notes = [];
    if (e.passions) notes.push(e.passions + " ont choisi leurs passions (facultatif)");
    if (e.google) notes.push("dont " + e.google + " départ(s) vers Google");
    if (e.attente) notes.push(e.attente + " compte(s) créé(s) par e-mail, en attente de confirmation");
    if (Array.isArray(e.refus) && e.refus.length) notes.push("refus : " + e.refus.slice(0, 5).map((x) => x.valeur + " " + x.n).join(" · "));
    if (notes.length) c.append(el("p", "discret", notes.join(" · ")));
    z.append(c);
  }
  function rendreCroissance(d) {
    rendreMois();
    const cr = d.croissance;
    const etat = $("croissanceEtat"), ch = vider("croissanceChiffres"), so = vider("croissanceSources"), li = vider("croissanceLiens"), re = vider("croissanceRetention");
    vider("croissanceEntonnoir");
    if (cr === undefined) { etat.textContent = "La fonction « pilotage » n'est pas encore à jour."; graphe("grapheActifs", []); return; }
    if (!cr) { nonLu("croissanceSources", "Croissance", "croissance"); etat.textContent = ""; graphe("grapheActifs", []); return; }
    if (cr.absente) {
      etat.textContent = "";
      so.append(carte("Pas encore allumée", "Migration", "Appliquer " + (cr.migration || "la migration de croissance") + " (npm run migration:appliquer) : la base agrégera alors les sources et les retours chaque heure.", "gris"));
      graphe("grapheActifs", []);
      return;
    }
    etat.textContent = "30 derniers jours" + (cr.agregeLe ? " · agrégé jusqu'au " + String(cr.agregeLe).slice(8, 10) + "/" + String(cr.agregeLe).slice(5, 7) : "") + " · public seulement (ni robots, ni équipe, ni tests).";
    ch.append(
      chiffre(cr.inscriptions, "inscriptions (30 j)", null, cr.conversion != null ? { texte: cr.conversion + " % des appareils venus" } : null),
      chiffre(cr.actifsHier, "comptes actifs hier", null, cr.moyenne7 != null ? { texte: "moyenne 7 j : " + cr.moyenne7 } : null),
      chiffre(cr.visites, "appareils venus (30 j)"),
      chiffre(pctTexte(cr.viralite), "inscriptions par bouche-à-oreille", null, { texte: "via un lien partagé par un membre" }),
    );
    if (!cr.sources || !cr.sources.length) so.append(carte("Aucune visite agrégée pour l'instant", "", "Les sources apparaissent à la première heure pleine après la migration.", ""));
    else {
      const c = el("article", "carte");
      const ul = el("ul", "liste-sources");
      cr.sources.slice(0, 12).forEach((s) => {
        const l = el("li", "source");
        l.append(el("span", "source-nom", s.libelle), el("span", "source-chiffres", s.visites + " venus · " + s.inscriptions + " inscrits" + (s.conversion != null ? " · " + s.conversion + " %" : "")));
        ul.append(l);
      });
      c.append(ul);
      so.append(c);
    }
    rendreEntonnoir(cr.entonnoir);
    if (cr.campagnes && cr.campagnes.length) so.append(carte("Campagnes (utm_campaign)", String(cr.campagnes.length), cr.campagnes.slice(0, 8).map((x) => x.valeur + " : " + x.n + " inscrit" + (x.n > 1 ? "s" : "")).join(" · "), ""));
    const lk = cr.liens || {};
    const cl = el("article", "carte");
    const cg = el("div", "chiffres chiffres-petits");
    cg.append(chiffre(lk.crees, "liens créés"), chiffre(lk.partages, "envoyés"), chiffre(lk.ouverts, "ouverts"), chiffre(lk.inscriptions, "comptes créés"));
    cl.append(cg);
    if (lk.canaux && lk.canaux.length) cl.append(el("p", "discret", "Envoyés par : " + lk.canaux.slice(0, 6).map((x) => x.valeur + " " + x.n).join(" · ")));
    li.append(cl);
    graphe("grapheActifs", cr.actifs || []);
    if (!cr.cohortes || !cr.cohortes.length) re.append(carte("Pas encore de cohorte", "", "Aucun compte confirmé ces 10 dernières semaines.", ""));
    else {
      const c = el("article", "carte");
      const t = el("table", "tableau-retention");
      const tete = el("tr");
      ["Semaine", "Comptes", "J1", "J7", "J30"].forEach((x) => tete.append(el("th", null, x)));
      t.append(tete);
      cr.cohortes.slice(0, 10).forEach((k) => {
        const r = el("tr");
        r.append(el("td", null, "du " + String(k.semaine).slice(8, 10) + "/" + String(k.semaine).slice(5, 7)), el("td", null, k.taille), el("td", null, pctTexte(k.j1)), el("td", null, pctTexte(k.j7)), el("td", null, pctTexte(k.j30)));
        t.append(r);
      });
      c.append(t);
      re.append(c);
    }
  }

  // Ce qui s'est passé : les changements du voyant notés par la veille (7 j).
  const NOMS_COULEUR = { vert: "Tout va bien", orange: "À surveiller", rouge: "Problème", gris: "Pas de nouvelles" };
  function rendreHistorique(d) {
    const h = vider("historique");
    if (!Array.isArray(d.historique)) { nonLu("historique", "Historique"); return; }
    if (!d.historique.length) { h.append(carte("Rien de noté cette semaine", "", "Le voyant n'a pas changé depuis 7 jours.", "")); return; }
    d.historique.forEach((x) => {
      const coul = Object.hasOwn(NOMS_COULEUR, x.couleur) ? x.couleur : "gris";
      const c = carte(NOMS_COULEUR[coul], x.dispo ? "" : "Site injoignable", (x.raisons || []).join(" · "), coul === "gris" ? "" : coul);
      c.append(el("p", "quand", ilYA(x.le) + " · " + dateCourte(x.le)));
      h.append(c);
    });
  }

  function rendreReglages(d) {
    // Protection automatique (2026-10-11) : les réglages distants.
    const prot = vider("protection");
    if (!d.reglages) nonLu("protection", "Protection", "reglages");
    else if (d.reglages.absente) prot.append(carte("Pas encore allumée", "Migration", "Appliquer " + (d.reglages.migration || "la migration des réglages distants") + " (npm run migration:appliquer) : la veille pourra alors ralentir l'app d'elle-même.", "gris"));
    else rendreProtection(prot, d.reglages);
    // L'agent de modération (2026-12-23) : son état, ce qu'il a fait, son interrupteur. Il vit dans la
    // lecture des signalements (`signalements.agent`) ; `null` = sa migration n'est pas appliquée.
    const mo = vider("moderation");
    const ag = d.signalements && d.signalements.agent;
    if (!d.signalements) nonLu("moderation", "Modération", "signalements");
    else if (!ag) mo.append(carte("Pas encore installé", "Migration", "L'agent de modération arrive avec sa migration (migration_moderation_agent). En attendant : les signalements des membres, et le masquage après 3 signalements.", "gris"));
    else {
      const cpt = ag.compteurs || {};
      const cm = carte("Agent de modération", String(ag.titre || ""), [String(ag.texte || ""),
        "7 derniers jours : " + (Number(cpt.examines7j) || 0) + " contenu(s) lu(s), " + (Number(cpt.masques7j) || 0) + " masqué(s)" + (Number(ag.enFile) > 0 ? ", " + Number(ag.enFile) + " en attente de lecture" : ""),
        "Il lit le texte des publications, des commentaires et des réponses. Il ne voit ni les images, ni les vidéos, ni les messages privés, ni les activités. Il ne supprime rien et ne suspend personne."].filter(Boolean).join(" · "),
        ["vert", "orange", "gris"].includes(ag.couleur) ? ag.couleur : "gris");
      // Un état illisible (la base ne répond pas) ne porte ni interrupteur ni mode : aucun bouton ne saurait quoi écrire.
      if (typeof ag.actif === "boolean") {
        bouton(cm, ag.actif ? "Mettre l'agent en pause" : "Remettre l'agent en service", { action: "moderation_agent", actif: !ag.actif });
        if (ag.actif) bouton(cm, ag.mode === "observation" ? "Le laisser masquer seul" : "Le passer en observation (il lit, sans masquer)", { action: "moderation_agent", mode: ag.mode === "observation" ? "applique" : "observation" });
        if (ag.actif && (ag.etat === "injoignable" || ag.etat === "non_etalonne")) bouton(cm, "Lui faire repasser son banc d'essai", { action: "moderation_agent", reetalonner: true });
      }
      mo.append(cm);
    }
    // Ce qui agit seul (2026-10-12) : réveil de la Sentinelle ; le retour arrière,
    // lui, n'est JAMAIS automatique — la veille le propose (sur l'accueil), le
    // pilote le fait.
    const au = d.autonomie;
    if (au) {
      prot.append(au.reveilSentinelle
        ? carte("Réveil de la Sentinelle", "Actif", "La veille fait passer la Sentinelle chaque heure, même quand GitHub ne sert pas son horaire. Et dès que 2 comptes de plus de 24 h ont un échec en 30 min (erreur ou appel refusé), elle la lance sans attendre (2 fois par heure et 12 fois par jour au plus).", "vert")
        : carte("Réveil de la Sentinelle", "Inactif", "Il faut le secret PILOTAGE_GITHUB_TOKEN sur la fonction « pilotage ». En attendant, la Sentinelle ne passe que quand GitHub sert son horaire : 3 à 4 fois par jour en pratique.", "gris"));
      const ra = au.retour || {};
      const cr = ra.mode === "proposer"
        ? carte("Retour arrière", "Proposé", "Si une mise en ligne provoque un échec nouveau chez 5 comptes de plus de 7 jours, tu es prévenu sur l'accueil et sur le téléphone. Un toucher sur « Régler », et la version d'avant revient. Jamais seul : un retrait automatique pourrait annuler un correctif de sécurité.", "vert")
        : carte("Retour arrière", "Éteint", "Pour l'activer, poser le secret PILOTAGE_NETLIFY_TOKEN (jeton Netlify) sur la fonction « pilotage » — Supabase › Edge Functions › pilotage › Secrets. En attendant, le retour arrière reste le geste `npm run rollback:netlify` sur le PC.", "gris");
      if (ra.jeton) boutonRetour(cr);
      prot.append(cr);
    }
    // Alertes
    const al = vider("alertes");
    const a = d.alertes;
    if (!a) nonLu("alertes", "Alertes");
    else {
      // Un ABONNEMENT n'est pas une réception (2026-11-06) : la carte dit combien
      // d'appareils sont abonnés ; la suivante, ce que leurs accusés prouvent.
      al.append(a.appareils
        ? carte(a.appareils + " appareil(s) abonné(s) aux alertes", "Abonné", "Tu es prévenu quand le voyant passe au rouge, quand le site ne répond plus, et quand c'est réglé.", "vert")
        : carte("Aucun appareil abonné aux alertes", "Inactif", "Ouvre PASSIO avec le compte éditeur et active les notifications quand elles sont proposées.", "orange"));
      rendreReception(al, d.reception);
      // L'adresse d'accusé (2026-11-07) : sans elle, rien ne se mesure — dit en FORMES.
      const ad = a.accuse;
      if (ad && ad.mesurable === false) al.append(carte("Accusés de réception impossibles", "Sans adresse",
        "La fonction n'a pas d'adresse d'accusé utilisable (URL : " + (ad.url || "?") + ", clé anon : " + (ad.anon || "?") + ", clés publiables : " + (ad.publiables || "?") + ").", "orange"));
      // Un essai À LA DEMANDE : la preuve, maintenant, que les alertes arrivent.
      if (a.appareils) {
        const ce = carte("Essayer les alertes", "", "Envoie une notification d'essai à tes appareils ; son accusé s'affiche ci-dessus dans la minute.");
        bouton(ce, "Envoyer un essai maintenant", { action: "essai" });
        al.append(ce);
      }
      const dispo = d.disponibilite;
      al.append(carte("Veille automatique", dispo && dispo.veilleLe ? "Active" : "Pas encore",
        dispo && dispo.veilleLe ? "dernier changement noté " + ilYA(dispo.veilleLe) + " · vérifie toutes les 5 min" : "Elle démarre quand la migration « pilotage_veille » est appliquée.",
        dispo && dispo.veilleLe ? "vert" : "gris"));
    }
  }

  // ─── Protection automatique ────────────────────────────────────────────────
  const NIVEAUX = ["Normal", "Économie (×2)", "Survie (×4)"];
  const EFFETS = ["", "rafraîchissements deux fois moins fréquents, temps réel endormi plus tôt",
    "rafraîchissements quatre fois moins fréquents, temps réel réservé à ce qu'on regarde"];
  const LIBELLES_COUPURES = {
    passio_invitations_v1: "Invitations", passio_invite_apres_creation_v1: "Inviter après avoir organisé",
    passio_liens_courts_v1: "Liens de partage courts", passio_irl_proposal_v1: "Proposer une activité",
    passio_rappels_push_v1: "Rappels d'activité (push)", passio_recap_semaine: "Récap de la semaine",
    passio_feed_rank: "Classement du fil", passio_feed_irl_bridge_v1: "Activités dans le fil",
    passio_feed_intents_v1: "Intentions du fil", passio_feed_window_v1: "Fenêtre du fil",
    passio_first_run_experience_v1: "Première visite guidée", flat_passions_v1: "Référentiel des passions plat",
  };
  const libelleCoupure = (k) => LIBELLES_COUPURES[k] ? LIBELLES_COUPURES[k] + " (" + k + ")" : k;
  function champ(tag, attrs) { const n = document.createElement(tag); n.className = "champ"; Object.entries(attrs || {}).forEach(([k, v]) => n.setAttribute(k, v)); return n; }
  function rendreProtection(zone, rg) {
    const dl = rg.delestage || { niveau: 0 };
    const n = [0, 1, 2].includes(dl.niveau) ? dl.niveau : 0;
    const qui = dl.pose_par === "pilote" ? "posé à la main" : dl.pose_par === "veille" ? "posé par la veille" : "réglage automatique";
    const cd = carte("Délestage : " + NIVEAUX[n], dl.pose_par === "pilote" ? "Manuel" : "Auto",
      [EFFETS[n], dl.motif, qui + (dl.maj ? " " + ilYA(dl.maj) : "")].filter(Boolean).join(" · "), n === 2 ? "rouge" : n === 1 ? "orange" : "vert");
    [0, 1, 2].forEach((k) => {
      if (k === n && dl.pose_par === "pilote") return;
      bouton(cd, NIVEAUX[k], { action: "reglages", cle: "delestage", valeur: { niveau: k } });
    });
    if (dl.pose_par === "pilote") bouton(cd, "Rendre à l'automatique", { action: "reglages", cle: "delestage", valeur: null });
    zone.append(cd);

    const coupees = (rg.coupures && rg.coupures.cles) || [];
    const cc = carte("Fonctionnalités coupées", coupees.length ? String(coupees.length) : "Aucune",
      coupees.length ? "Éteintes chez tout le monde : " + coupees.map(libelleCoupure).join(", ") : "Rien n'est coupé à distance.", coupees.length ? "orange" : "vert");
    coupees.forEach((k) => bouton(cc, "Rallumer : " + (LIBELLES_COUPURES[k] || k), { action: "reglages", cle: "coupures", valeur: { cles: coupees.filter((x) => x !== k) } }));
    const possibles = (rg.coupuresPossibles || []).filter((k) => !coupees.includes(k));
    if (possibles.length) {
      const sel = champ("select", { "aria-label": "Fonctionnalité à couper", id: "coupureChoix" });
      possibles.forEach((k) => { const o = document.createElement("option"); o.value = k; o.textContent = libelleCoupure(k); sel.append(o); });
      actions(cc).append(sel);
      bouton(cc, "Couper chez tout le monde", () => ({ action: "reglages", cle: "coupures", valeur: { cles: coupees.concat([sel.value]) } }));
    }
    zone.append(cc);

    const mp = rg.medias_proteges || { actif: false, disponible: false };
    const cm = carte("Médias protégés", mp.disponible ? (mp.actif === true ? "Activés" : "Suspendus") : "Indisponibles",
      mp.disponible ? "Suspendre ferme les nouveaux envois et les prochaines lectures. Les fichiers déjà téléchargés ne peuvent pas être rappelés." : "La migration et la recette des médias protégés doivent être livrées avant activation.", mp.actif === true ? "vert" : "orange");
    if (mp.disponible === true) bouton(cm, mp.actif === true ? "Suspendre les médias protégés" : "Activer les médias protégés", { action: "reglages", cle: "medias_proteges", valeur: { actif: mp.actif !== true } });
    zone.append(cm);

    const b = rg.bandeau;
    const cb = carte("Message à tous", b ? (b.niveau === "alerte" ? "Alerte" : "Info") : "Aucun", b ? "« " + b.texte + " »" : "Aucun message affiché.", b ? (b.niveau === "alerte" ? "rouge" : "orange") : "vert");
    if (b) bouton(cb, "Retirer le message", { action: "reglages", cle: "bandeau", valeur: null });
    const txt = champ("input", { type: "text", maxlength: "200", placeholder: "Ex. : inscriptions par e-mail saturées, passe par Google", "aria-label": "Texte du message", id: "bandeauTexte" });
    const niv = champ("select", { "aria-label": "Niveau du message", id: "bandeauNiveau" });
    [["info", "Info"], ["alerte", "Alerte"]].forEach(([v, l]) => { const o = document.createElement("option"); o.value = v; o.textContent = l; niv.append(o); });
    actions(cb).append(txt, niv);
    bouton(cb, "Afficher à tous", () => { const t = txt.value.trim(); if (!t) { erreur("Écris d'abord le message."); return null; } return { action: "reglages", cle: "bandeau", valeur: { texte: t, niveau: niv.value } }; });
    zone.append(cb);
  }

  // Un geste qui tombe PENDANT une lecture ne doit pas laisser l'écran sur
  // l'état d'avant : la lecture en cours finit, puis une seconde part. Et une
  // relecture ne repeint jamais sous un geste armé : son bouton « Annuler »
  // disparaîtrait ; elle attend qu'il soit parti ou annulé.
  // `frais` : relu juste après un geste, sans le cache de GitHub de la fonction (2 min par isolat).
  let aRelire = false, aRelireFrais = false, derniereLecture = null;
  function relireSiAttendu() { if (aRelire && !armes.size && !enCours) { const f = aRelireFrais; aRelire = false; aRelireFrais = false; actualiser(f); } }
  async function actualiser(frais) {
    const fraiche = frais === true;
    if (enCours || armes.size) { aRelire = true; aRelireFrais = aRelireFrais || fraiche; return; }
    enCours = true; $("actualiser").classList.add("tourne");
    try {
      const d = await appeler(fraiche ? { action: "etat", frais: true } : { action: "etat" });
      derniere = Date.now(); derniereLecture = d;
      if (armes.size) aRelire = true;
      else rendre(d);
      erreur("");
    } catch (e) {
      if (e.status === 401) { ecran("connexion"); return; }
      if (e.status === 403 && /second facteur/i.test(e.message)) {
        // Exigé par la fonction (PILOTAGE_EXIGER_AAL2) : on demande le code, ou l'on montre où l'ajouter.
        // Jamais l'écran de refus, qui fermerait aussi les Réglages où s'inscrit le facteur.
        if (await facteurTotpVerifie()) { demanderSecondFacteur("Le pilotage demande ton second facteur."); return; }
        erreur("Le pilotage exige un second facteur : ajoute-le dans Réglages, rubrique « Second facteur ».");
        return;
      }
      if (e.status === 403) { ecran("refus"); $("refusTexte").textContent = "Le compte " + (compte || "") + " n'a pas accès au pilotage. Connecte-toi avec le compte de l'éditeur."; return; }
      erreur(e.status === 404 ? "La fonction « pilotage » n'est pas encore déployée." : "Lecture impossible : " + e.message + ". Dernières données conservées.");
    } finally {
      enCours = false; $("actualiser").classList.remove("tourne"); majEtat();
      relireSiAttendu();
    }
  }
  // Le bouton « Actualiser » relit au frais : c'est ce que veut celui qui le touche.
  $("actualiser").addEventListener("click", () => {
    if ($("ouvertures").classList.contains("actif")) chargerOuvertures(true);
    actualiser(true);
  });
  // Quitter la page fait partir ce qui était armé (voir `armer`).
  function partirTout() { pageQuittee = true; [...armes].forEach((a) => a.partir()); }
  window.addEventListener("pagehide", partirTout);

  // ─── Connexion ────────────────────────────────────────────────────────────
  $("cxGoogle").addEventListener("click", async () => {
    const { error } = await sb.auth.signInWithOAuth({ provider: "google", options: { redirectTo: location.origin + "/pilotage/" } });
    if (error) { $("cxErreur").hidden = false; $("cxErreur").textContent = "Connexion Google impossible : " + error.message; }
  });
  async function deconnecter() {
    try { await sb.auth.signOut(); } catch (_e) { /* on quitte quand même */ }
    ecran("connexion");
  }
  // Déconnecte aussi de PASSIO sur ce téléphone : retoucher pendant 5 s l'annule, comme tout geste.
  toucher($("deconnexion"), null, deconnecter);
  $("refusDeco").addEventListener("click", deconnecter);

  // ─── Second facteur (TOTP) ──────────────────────────────────────
  // La fonction `pilotage` sait exiger un second facteur (PILOTAGE_EXIGER_AAL2), mais rien ne permettait
  // d'en inscrire un (audit de sécurité du 06/11, A-01 : condition du GO). L'inscription vit dans les
  // Réglages ; une fois un facteur vérifié, son code est demandé à chaque ouverture, avant l'application.
  // Les valeurs reçues de l'Auth s'affichent en texte ; le code QR est une image `data:image/svg+xml`.
  //
  // ⏸ SUSPENDU le 08/11 à la demande de Benjamin (« on le remettra plus tard ») : le code n'est plus
  // demandé à l'ouverture, et le secret PILOTAGE_EXIGER_AAL2 est retiré de la fonction. Le facteur
  // inscrit reste inscrit. Si la fonction l'exige de nouveau, le code est quand même demandé (voir
  // `actualiser`) : le pilotage ne se ferme jamais à son éditeur. POUR LE REMETTRE : `true` ici, puis
  // `supabase secrets set PILOTAGE_EXIGER_AAL2=1`.
  const SECOND_FACTEUR_A_L_OUVERTURE = false;
  let sfInscription = null, sfEnCours = false;
  function codeValide(v) { return /^\d{6}$/.test(String(v || "").replace(/\s+/g, "")); }
  async function niveauSession() {
    try {
      const { data, error } = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
      return error ? null : data;
    } catch (_e) { return null; }
  }
  async function facteurTotpVerifie() {
    try {
      const { data, error } = await sb.auth.mfa.listFactors();
      if (error || !data) return null;
      const f = (data.totp || []).find((x) => x.status === "verified");
      return f ? f.id : null;
    } catch (_e) { return null; }
  }
  async function verifierCode(factorId, code) {
    const { error } = await sb.auth.mfa.challengeAndVerify({ factorId, code: String(code).replace(/\s+/g, "") });
    if (error) throw error;
  }
  function demanderSecondFacteur(message) {
    ecran("second");
    $("sfErreur").hidden = !message; $("sfErreur").textContent = message || "";
    $("sfCode").value = "";
    try { $("sfCode").focus(); } catch (_e) { /* sans focus, le champ reste utilisable */ }
  }
  async function validerSecondFacteur() {
    if (sfEnCours) return;
    if (!codeValide($("sfCode").value)) { $("sfErreur").hidden = false; $("sfErreur").textContent = "Le code fait 6 chiffres."; return; }
    sfEnCours = true; $("sfValider").disabled = true;
    try {
      const id = await facteurTotpVerifie();
      if (!id) throw new Error("aucun facteur vérifié sur ce compte");
      await verifierCode(id, $("sfCode").value);
      $("sfErreur").hidden = true;
      await demarrer();
    } catch (e) {
      $("sfErreur").hidden = false;
      $("sfErreur").textContent = "Code refusé : " + ((e && e.message) || "réessaie avec le code suivant") + ".";
    } finally { sfEnCours = false; $("sfValider").disabled = false; }
  }
  $("sfValider").addEventListener("click", validerSecondFacteur);
  $("sfCode").addEventListener("keydown", (e) => { if (e.key === "Enter") validerSecondFacteur(); });
  $("sfDeco").addEventListener("click", deconnecter);

  async function rendreSecondFacteur() {
    const zone = vider("secondFacteur");
    let facteurs, niveau;
    try {
      const { data, error } = await sb.auth.mfa.listFactors();
      if (error) throw error;
      facteurs = data || {};
      niveau = await niveauSession();
    } catch (e) {
      zone.append(carte("Second facteur", "Non lu", "État illisible : " + ((e && e.message) || "erreur") + ".", "gris"));
      return;
    }
    vider("secondFacteur");
    if ((facteurs.totp || []).some((f) => f.status === "verified")) {
      zone.append(carte("Application d'authentification", SECOND_FACTEUR_A_L_OUVERTURE ? "Actif" : "Suspendu",
        (SECOND_FACTEUR_A_L_OUVERTURE ? "Un code est demandé à chaque ouverture du pilotage. "
          : "Inscrite, mais son code n'est plus demandé pour l'instant. ")
        + (niveau && niveau.currentLevel === "aal2" ? "Cette session est vérifiée." : "Cette session n'est pas encore vérifiée."),
        SECOND_FACTEUR_A_L_OUVERTURE ? "vert" : "gris"));
      return;
    }
    if (sfInscription) { zone.append(carteInscription()); return; }
    const c = carte("Aucun second facteur", "À faire",
      "Ajoute une application d'authentification (Google Authenticator, 1Password, Authy…). Le pilotage pourra ensuite l'exiger.", "orange");
    const b = el("button", "btn btn-plein", "Ajouter un second facteur"); b.type = "button"; b.id = "sfAjouter";
    b.addEventListener("click", commencerInscription);
    actions(c).append(b);
    zone.append(c);
  }
  async function commencerInscription() {
    try {
      // Une inscription abandonnée laisse un facteur « non vérifié » qui gênerait la suivante : on le retire.
      const { data } = await sb.auth.mfa.listFactors();
      for (const f of (data && data.all) || []) {
        if (f.factor_type === "totp" && f.status !== "verified") {
          try { await sb.auth.mfa.unenroll({ factorId: f.id }); } catch (_e) { /* l'inscription dira ce qui bloque */ }
        }
      }
      const { data: d, error } = await sb.auth.mfa.enroll({ factorType: "totp", friendlyName: "Pilotage " + new Date().toISOString().slice(0, 10) });
      if (error) throw error;
      sfInscription = { id: d.id, qr: d.totp && d.totp.qr_code, secret: d.totp && d.totp.secret, uri: d.totp && d.totp.uri };
    } catch (e) {
      sfInscription = null;
      erreur("Inscription impossible : " + ((e && e.message) || "erreur") + ".");
    }
    rendreSecondFacteur();
  }
  function carteInscription() {
    const c = carte("Scanne ce code", "En cours",
      "Sur ce téléphone : touche le bouton, ton application d'authentification ajoute le compte. Depuis un autre appareil : scanne le code. Saisis ensuite les 6 chiffres affichés.", "orange");
    // Le pilotage s'ouvre surtout sur le téléphone même qui porte l'application : un code QR ne s'y scanne pas.
    // Le lien `otpauth://` ouvre Google Authenticator, Microsoft Authenticator, 1Password… avec le compte prérempli,
    // sans que la clé passe par une note ou un message (vécu le 08/11 : clé recopiée dans une note, puis en capture).
    // Seule exception aux liens de LIENS_SURS : ce schéma n'ouvre qu'une application du téléphone, et l'adresse vient de l'Auth.
    if (typeof sfInscription.uri === "string" && /^otpauth:\/\/totp\/[^\s"'<>]+$/.test(sfInscription.uri)) {
      const appli = el("a", "btn btn-plein btn-lien", "Ajouter à mon application d'authentification");
      appli.href = sfInscription.uri; appli.id = "sfOuvrirAppli";
      c.append(appli);
    }
    if (typeof sfInscription.qr === "string" && /^data:image\/svg\+xml[;,]/.test(sfInscription.qr)) {
      const img = el("img", "qr-code"); img.src = sfInscription.qr; img.alt = "Code QR à scanner"; img.width = 200; img.height = 200;
      c.append(img);
    }
    if (sfInscription.secret) {
      c.append(el("p", "discret", "Ou saisis cette clé à la main dans l'application, et nulle part ailleurs : ni note, ni message, ni capture."));
      c.append(el("p", "cle-totp", sfInscription.secret));
    }
    const champ = el("input", "champ-code"); champ.id = "sfInscriptionCode"; champ.type = "text";
    champ.inputMode = "numeric"; champ.autocomplete = "one-time-code"; champ.maxLength = 7; champ.setAttribute("aria-label", "Code à 6 chiffres");
    const err = el("p", "erreur"); err.hidden = true; err.setAttribute("role", "alert");
    c.append(champ, err);
    const ok = el("button", "btn btn-plein", "Vérifier et activer"); ok.type = "button"; ok.id = "sfActiver";
    const non = el("button", "btn", "Annuler"); non.type = "button";
    ok.addEventListener("click", async () => {
      if (!codeValide(champ.value)) { err.hidden = false; err.textContent = "Le code fait 6 chiffres."; return; }
      ok.disabled = true;
      try {
        await verifierCode(sfInscription.id, champ.value);
        sfInscription = null;
        succes("Second facteur activé.");
        rendreSecondFacteur();
      } catch (e) {
        err.hidden = false; err.textContent = "Code refusé : " + ((e && e.message) || "réessaie avec le code suivant") + ".";
      } finally { ok.disabled = false; }
    });
    non.addEventListener("click", async () => {
      const id = sfInscription && sfInscription.id;
      sfInscription = null;
      if (id) { try { await sb.auth.mfa.unenroll({ factorId: id }); } catch (_e) { /* retiré à la prochaine inscription */ } }
      rendreSecondFacteur();
    });
    actions(c).append(ok, non);
    return c;
  }

  // ─── Installation ─────────────────────────────────────────────────────────
  let invitation = null;
  window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); invitation = e; majInstall(); });
  function majInstall() {
    const installe = window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
    $("installer").hidden = !invitation || installe;
    $("installTexte").textContent = installe ? "C'est fait : le pilotage est installé sur ce téléphone."
      : /iphone|ipad|ipod/i.test(navigator.userAgent) ? "Sur iPhone : dans Safari, touche Partager (carré avec une flèche), puis « Sur l'écran d'accueil »."
      : invitation ? "Touche le bouton ci-dessous pour l'ajouter à ton écran d'accueil."
      : "Sur Android : menu ⋮ de Chrome, puis « Installer l'application » ou « Ajouter à l'écran d'accueil ».";
  }
  $("installer").addEventListener("click", async () => { if (!invitation) return; invitation.prompt(); try { await invitation.userChoice; } catch (_e) { /* refus */ } invitation = null; majInstall(); });

  // ─── Démarrage ────────────────────────────────────────────────────────────
  let demarre = false;
  async function demarrer() {
    if (!sb) { ecran("connexion"); $("cxErreur").hidden = false; $("cxErreur").textContent = "Bibliothèque Supabase introuvable."; return; }
    const { data } = await sb.auth.getSession();
    const session = data && data.session;
    if (!session) { ecran("connexion"); return; }
    compte = session.user && session.user.email;
    // Un facteur vérifié et une session encore en aal1 : le code d'abord, l'application ensuite.
    // Suspendu (SECOND_FACTEUR_A_L_OUVERTURE) : l'application directement.
    const niveau = SECOND_FACTEUR_A_L_OUVERTURE ? await niveauSession() : null;
    if (niveau && niveau.nextLevel === "aal2" && niveau.currentLevel !== "aal2") { demanderSecondFacteur(""); return; }
    ecran("app");
    vider("compte").append(carte(compte || "Compte", "Connecté", "Session partagée avec PASSIO sur ce téléphone."));
    majInstall();
    // Une seule fois : Supabase redit « SIGNED_IN » au retour sur l'onglet, sans que la page ait à bouger.
    if (!demarre) { demarre = true; const vue = vueDuLien(); if (vue !== "accueil") afficher(vue); }
    await actualiser();
  }
  sb && sb.auth.onAuthStateChange((ev) => { if (ev === "SIGNED_IN") setTimeout(demarrer, 0); });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") { partirTout(); return; }
    pageQuittee = false;
    if (!$("app").hidden && Date.now() - derniere > 20000) actualiser();
  });
  window.addEventListener("online", () => { majEtat(); if (!$("app").hidden) actualiser(); });
  window.addEventListener("offline", majEtat);
  setInterval(() => { majEtat(); if (!$("app").hidden && document.visibilityState === "visible" && Date.now() - derniere >= 60000) actualiser(); }, 5000);
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("/pilotage/sw.js", { scope: "/pilotage/" }).catch(() => {});
  demarrer();
})();
