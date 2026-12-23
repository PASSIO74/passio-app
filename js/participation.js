// Réponses à une activité. Une seule session active, aucune dépendance au DOM.
// Les appels publics de l'interface restent dans app-07 et app-08.
const passioParticipation = (() => {
  const origine = new WeakMap();
  // Par objet serveur, sans conserver l'activité, le compte ou son adresse.
  const acces = new WeakMap();
  let active;

  function creer(etat, compte) {
    const files = new Map();
    const abandons = new Map();
    const dernierGeste = new Map();
    const lecturesDepassees = new Map();
    const identite = Symbol();
    let ordre = 0, derniereFusion = 0, derniereLecture = 0;
    const actuelle = () => state === etat && MY_UID === compte && active === session;

    // L'écran du compte suivant peut réutiliser le même état avant le retour
    // du réseau. Défaire les gestes en vol AVANT de lui donner la main.
    function fermer() {
      for (const [id, abandonner] of abandons) {
        abandons.delete(id);
        abandonner();
      }
    }

    // Un retrait ne doit pas passer entre l'UPDATE et l'INSERT d'une inscription.
    // Deux activités différentes restent indépendantes. Une garde qui arrête le
    // geste avant son affichage optimiste ne rend pas une lecture obsolète.
    function executer(id, action) {
      let pose = false;
      function marquer(abandonner) {
        pose = true;
        if (abandonner) abandons.set(id, abandonner);
      }
      const lancer = () => actuelle() ? action(marquer, actuelle) : undefined;
      const precedent = files.get(id);
      const geste = precedent ? precedent.then(lancer) : lancer();
      function regler() {
        if (!actuelle()) fermer();
        abandons.delete(id);
        if (pose) dernierGeste.set(id, ++ordre);
        if (files.get(id) === fin) files.delete(id);
      }
      // L'appelant peut relire dès son await. Régler la file avant de lui
      // rendre la main, même si le geste provient d'un autre contexte JS.
      const verdict = Promise.resolve(geste).finally(regler);
      const fin = verdict.catch(() => {});
      files.set(id, fin);
      return verdict;
    }

    async function lire(client, memoriserRefus) {
      const debut = ++ordre;
      try {
        let resultat = await client.from("event_attendees")
          .select("event_id,rsvp,checked_in_at").eq("user_id", compte);
        if (!actuelle()) return null;
        if (resultat.error) {
          if (memoriserRefus(resultat.error, "supaLoadMyRsvps")) return null;
          // Une panne réseau ne doit jamais transformer une liste d'attente en
          // « je viens ». Le repli ne vaut que pour un ancien schéma sans RSVP.
          const colonnes = colonneAbsente(resultat.error, "checked_in_at") ? "event_id,rsvp"
            : colonneAbsente(resultat.error, "rsvp") ? "event_id" : null;
          if (!colonnes) return null;
          resultat = await client.from("event_attendees").select(colonnes).eq("user_id", compte);
          if (!actuelle()) return null;
          if (resultat.error) {
            memoriserRefus(resultat.error, "supaLoadMyRsvps (ancien schéma)");
            return null;
          }
        }
        if (!Array.isArray(resultat.data)) return null;
        const reponses = Object.create(null);
        for (const ligne of resultat.data) {
          reponses[ligne.event_id] = { rsvp: ligne.rsvp || "going", checkedIn: !!ligne.checked_in_at };
        }
        origine.set(reponses, { session, debut });
        derniereLecture = Date.now();
        return reponses;
      } catch (_) { return null; }
    }

    function fusionner(reponses, remplacer, trouver) {
      if (!actuelle() || !etat || !etat.user || !reponses || typeof reponses !== "object") return false;
      const source = origine.get(reponses);
      if (source && (source.session !== session || source.debut < derniereFusion)) return false;
      if (source) derniereFusion = source.debut;
      // Un ordre logique distingue aussi deux opérations dans la même milliseconde.
      const garder = id => files.has(id) || !!(source && dernierGeste.get(id) > source.debut);
      const user = etat.user;
      user.eventRsvp = user.eventRsvp || {};
      user.checkedInEvents = user.checkedInEvents || [];
      if (remplacer === true) {
        for (const id of Object.keys(user.eventRsvp)) {
          if (Object.prototype.hasOwnProperty.call(reponses, id) || garder(id)) continue;
          const ev = trouver(id);
          if (ev && ev.fromSupabase) delete user.eventRsvp[id];
        }
      }
      for (const id of Object.keys(reponses)) {
        if (garder(id)) continue;
        user.eventRsvp[id] = reponses[id].rsvp;
        if (reponses[id].checkedIn && !user.checkedInEvents.includes(id)) user.checkedInEvents.push(id);
      }
      user.joinedEvents = Object.keys(user.eventRsvp)
        .filter(id => user.eventRsvp[id] === "going" || user.eventRsvp[id] === "maybe");
      return true;
    }

    async function enregistrer(client, id, rsvp, assurerProfil) {
      try {
        await assurerProfil();
        if (!actuelle()) return refus();
        // RETURNING * demanderait aussi les colonnes d'évaluation privées.
        const modif = await client.from("event_attendees").update({ rsvp })
          .eq("event_id", id).eq("user_id", compte).select("event_id");
        if (!actuelle()) return refus();
        if (!modif.error && modif.data && modif.data.length) return { ok: true };
        if (motifRefus(modif.error)) return refus(modif.error);
        const ligne = { event_id: id, user_id: compte, created_at: new Date().toISOString() };
        const ajout = await client.from("event_attendees").insert({ ...ligne, rsvp });
        if (!ajout.error) return { ok: true };
        // Un doublon ne garantit pas que la réponse demandée a été enregistrée.
        // Sans cette colonne la seule opération représentable est « je viens ».
        if (rsvp === "going" && actuelle() && colonneAbsente(ajout.error, "rsvp")) {
          const ancien = await client.from("event_attendees").insert(ligne);
          return ancien.error ? refus(ancien.error) : { ok: true };
        }
        return refus(ajout.error);
      } catch (_) { return refus(); }
    }

    async function retirer(client, id, verdict) {
      try {
        const res = await client.from("event_attendees").delete()
          .eq("event_id", id).eq("user_id", compte).select("event_id");
        return actuelle() && verdict(res, { label: "désinscription d'événement" }).ok;
      } catch (_) { return false; }
    }

    // On compare le départ des lectures d'accès, indépendamment du départ
    // de la liste (qui charge aussi les profils puis les participants).
    function noterListe(sorties, numero) {
      // Marquer aussi les lignes qu'un refus exclura de la fusion : elles
      // ne doivent pas être réutilisables dans une autre session.
      const lecture = { identite, numero };
      for (const ev of sorties) acces.set(ev, lecture);
      return sorties;
    }

    function cibleAcces(id, numero) {
      if (!actuelle() || numero <= lecturesDepassees.get(id)) return {};
      const liste = etat.seed?.events;
      const index = liste?.findIndex(ev => ev && ev.id === id && ev.fromSupabase) ?? -1;
      if (index < 0) return {};
      let cible = liste[index];
      const avant = acces.get(cible);
      if (avant && avant.identite !== identite) {
        // Une reconnexion peut conserver le même état. Détacher la ligne ET
        // le tableau : l'ancienne réponse ne reçoit ni les nouveaux droits ni
        // la marque qui lui permettrait de fusionner dans cette session.
        cible = { ...cible };
        etat.seed.events = liste.slice();
        etat.seed.events[index] = cible;
      } else if (avant && avant.numero > numero) {
        return { accordPlusRecent: cible._accesPrive === true };
      }
      acces.set(cible, { identite, numero });
      return { cible };
    }

    // Une liste plus ancienne peut encore actualiser le titre, le statut,
    // les compteurs… sans rétablir un accès révoqué ni perdre une confirmation.
    function fusionnerAcces(ev, precedente) {
      const lecture = acces.get(ev);
      if (!lecture) return true;
      if (lecture.identite !== identite) return false;
      const connue = acces.get(precedente);
      if (connue && connue.identite === identite && connue.numero > lecture.numero) {
        for (const champ of ["address", "contact", "_accesPrive", "_adresseInconnue"]) ev[champ] = precedente[champ];
        acces.set(ev, connue);
      }
      return true;
    }

    // Une liste partie avant le refus peut encore présenter l'activité comme
    // ouverte. Une nouvelle lecture pourra la rétablir si elle a été rouverte.
    const session = { actuelle, fermer, executer, lire, fusionner, enregistrer, retirer,
      noterListe, cibleAcces, fusionnerAcces,
      invaliderSortie: (id, numero) => lecturesDepassees.set(id, numero),
      sortieDepassee: ev => ev._lectureSortie <= lecturesDepassees.get(ev.id),
      lectureRecente: () => Date.now() - derniereLecture < 30000 };
    return session;
  }

  function colonneAbsente(error, colonne) {
    return ["42703", "PGRST204"].includes(String(error.code)) && String(error.message || "").includes(colonne);
  }

  function refus(error) {
    return { ok: false, motif: motifRefus(error), code: error && error.code ? String(error.code) : null };
  }

  // Les seules raisons affichables viennent des codes fermés du serveur.
  // Une activité bloquée reste présentée comme indisponible.
  function motifRefus(error) {
    const message = String(error && error.message || "");
    const activite = /activite_(complete|annulee|passee|introuvable)/.exec(message);
    if (activite) return activite[1];
    if (/inscriptions_jour_limite/.test(message)) return "limite";
    const nouvelle = /redemande_(trop_tot|epuisee)/.exec(message);
    if (nouvelle) return nouvelle[0];
    if (/organisateur_bloque/.test(message)) return "bloque";
    return String(error && error.code) === "23503" ? "introuvable" : null;
  }

  return function sessionParticipation() {
    if (!active || !active.actuelle()) {
      const precedente = active;
      active = creer(state, MY_UID);
      if (precedente) precedente.fermer();
    }
    return active;
  };
})();
