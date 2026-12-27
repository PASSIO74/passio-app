function closePost() {
  if(typeof _postDetailProjectionSequence==="number")_postDetailProjectionSequence++;
  const page = document.getElementById("postDetailPage");
  const etaitOuverte = !!(page && page.style.display && page.style.display !== "none");
  if (page) page.querySelectorAll('video[data-video-public-src]').forEach(arreterVideoPublique);
  if (page) page.style.display = "none";
  // Reprend l'entrée posée par openPost — sinon elle reste morte sur la pile et
  // avale un appui « retour ». Inerte quand la fermeture VIENT d'un retour.
  if (etaitOuverte && typeof releaseOverlayHistory === "function") releaseOverlayHistory();
  // Ouverte depuis le profil VISITÉ (openPost a fermé sa modale) : on y revient.
  // Une navigation (goTo) ou une suppression remettent la marque à null AVANT.
  const retour = window._postRetourProfil;
  window._postRetourProfil = null;
  if (etaitOuverte && retour && typeof openUserProfile === "function") {
    setTimeout(function () { try { openUserProfile(retour); } catch (e) {} }, 0);
  }
}

function sharePost(id) {
  const post = findPostAnywhere(id);
  if (!post) { toast("Le contenu original n'est plus disponible."); return; }
  const txt = String(post.text || post.caption || "");
  const extrait = txt.length > 100 ? txt.slice(0, 100) + "…" : txt;
  const auteur = post.authorName || "Passionné";
  // Le lien doit OUVRIR la publication, pas la page d'accueil (2026-10-03) :
  // `#post-<id>` est lu par `_ouvrirLienPartage` (app-06).
  const rawUrl = (typeof lienPartagePublication === "function") ? lienPartagePublication(id) : "https://passio-app.netlify.app";
  const url = (window.tel && tel.shareLink) ? tel.shareLink(rawUrl, "post", id, navigator.share ? "native" : "clipboard") : rawUrl;
  // LOT-12 (PAR-C10) : le message NOMME l'auteur — jamais le texte de Léa collé
  // sans son nom, comme si l'expéditeur l'avait écrit. Depuis le 2026-11-14, il
  // ne recopie plus l'extrait : l'aperçu du lien le montre déjà.
  ouvrirFeuillePartage({
    quoi: "publication", titre: "", auteur: auteur, extrait: extrait,
    vignette: post.image || post.photo || post.poster || post.coverPhotoUrl || "",
    url: url,
    message: "Regarde ce qu'a partagé " + auteur + " sur PASSIO 👀",
    idEnvoyer: "_shareOutBtn", idRepublier: "_shareInFeedBtn",
    republier: function () { sharePostInFeed(id); },
    maStory: (typeof publicationPartageableEnStory === "function" && publicationPartageableEnStory(post))
      ? function () { ajouterPublicationAMaStory(id); } : null,
  });
}

async function sharePostInFeed(id) {
  const btn = document.getElementById("_shareInFeedBtn");
  if (btn) { btn.disabled = true; btn.textContent = "Partage en cours…"; }

  if (typeof MY_UID === "undefined" || !MY_UID) {
    toast("Connexion requise pour partager ce contenu.");
    closeModal();
    return;
  }

  const post = findPostAnywhere(id);
  if (!post) { toast("Le contenu original n'est plus disponible."); closeModal(); return; }

  try { window.tel && tel.action("share_post", { postId: id }); } catch (e) {}

  const prof = currentProfile();
  const g = state.user.general || {};
  let authorName = g.username || prof?.name || "Moi";

  if (!g.username && typeof supa !== "undefined" && supa && MY_UID) {
    try {
      const { data } = await supa.from("profiles").select("username").eq("id", MY_UID).maybeSingle();
      if (data?.username) { state.user.general.username = data.username; authorName = data.username; }
    } catch(e) {}
  }

  const passion = passionById(post.passion) || { label: post.passion || "", emoji: "✨" };
  const txt = post.text || post.caption || "";

  const newPost = {
    id: "post_" + Date.now() + "_" + Math.random().toString(36).substr(2, 9),
    type: "text",
    authorId: MY_UID,
    authorName: authorName,
    authorEmoji: prof?.emoji || g.emoji || "✨",
    authorColor: prof?.color || g.color || "#8b5cf6",
    // ⚠️ PAS d'escapeHtml : voir la note de `shareReelInFeed` (app-05) — `text`
    // est échappé à l'affichage, l'échapper ici le fait passer deux fois.
    // LOT-10 (PAR-C06) : la carte citée montre l'originale ; le texte stocké reste
    // une phrase sobre, lisible par un client qui n'a pas encore la carte.
    text: "A partagé une publication de " + (post.authorName || "Passionné"),
    // Le repartage est MA publication : il hérite du classement de la source
    // quand celui-ci peut partir, et retombe sur le mien sinon. `posts` est en
    // politique OBLIGATOIRE (ADR-010) — `null` ferait refuser l'envoi.
    passion: passionDeRepartage(post.passion),
    mood: post.mood || "all",
    createdAt: Date.now(),
    timestamp: Date.now(),
    likes: 0,
    comments: [],
    sharedReel: id,
    sharedReelData: {
      id: post.id,
      text: txt,
      authorName: post.authorName || "Passionné",
      authorEmoji: post.authorEmoji || "✨",
      authorColor: post.authorColor || "#8b5cf6",
      passion: post.passion,
      media: (function () { var m = post.image || post.photo || post.poster || post.coverPhotoUrl || ""; return /^data:/.test(String(m)) ? "" : m; })(),
      isReel: !!post.isReel,
    }
  };

  if (!state.userPosts) state.userPosts = [];
  // ⚠️ Refus AVANT la mutation locale — cf. `mePublish` (app-08). Le bouton est
  // rendu à son état initial : le geste a échoué, il doit rester possible.
  if (typeof publicationRefuseeFautePassion === "function"
      && publicationRefuseeFautePassion(newPost.passion)) {
    if (btn) { btn.disabled = false; btn.textContent = "Republier dans mon fil"; }
    closeModal();
    return;
  }
  state.userPosts.push(newPost);
  saveState();

  closeModal();
  setTimeout(() => { goTo("feed"); setTimeout(() => renderFeed(), 100); }, 100);
  toast("Publication partagée avec succès.", "success");

  if (typeof supa !== "undefined" && supa) {
    try {
      const syncPromise = supaPublishPostWithRetry(newPost);
      const timeout = new Promise(resolve => setTimeout(() => resolve(false), 5000));
      const ok = await Promise.race([syncPromise, timeout]);
      if (!ok) console.warn("⚠️ [SHARE] Sync timeout — partagé localement uniquement");
    } catch(e) {
      console.warn("⚠️ [SHARE] Erreur sync:", e.message);
      toast("Impossible de partager ce contenu pour le moment.");
    }
  }
}

// Cette relecture atteste qu'une publication de l'auteur existe côté serveur.
// Elle reste utile à l'édition même après la suppression des compteurs.
function _maPublicationRelue(id) {
  return (window._mesPublicationsServeur || []).find(function (p) { return p && p.id === id && p.fromSupabase; }) || null;
}

// ===== DOC VIEWER — SUPPRIMÉ (ADR-009) =====
// ===== DOC VIEWER — SUPPRIMÉ (ADR-009) =====
// Les deux documents « Passia expliqué » et la visionneuse qui les affichait ne
// s'ouvraient que depuis l'onglet Crypto du Wallet, lui-même retiré. Ils
// décrivaient un système qui n'existe plus.

// ══════════════════════════════════════════════════════════════════════════
// CARNET DE VOYAGE — FONCTIONNALITÉ RETIRÉE (refonte multi-passion, §6)
// ──────────────────────────────────────────────────────────────────────────
// Tout le moteur « Carnet de voyage » vivait ici, de la ligne 366 à la fin du
// fichier : éditeur de carnet, viewer plein écran, CDV Live et ses étapes,
// commentaires et réactions d'étape, « Mes lieux », passeport de voyage,
// statistiques, géocodage, liens profonds `#cdv-live-<id>` et `#carnet-<id>`.
// Environ 4 500 lignes, retirées d'un bloc — leur seule porte d'entrée était
// l'écran CDV, lui-même supprimé.
//
// ⚠️ AUCUNE DONNÉE N'EST DÉTRUITE, et c'est délibéré : les carnets déjà écrits
// restent dans `localStorage["passio_cdv_lives"]`, dans les publications de
// type `vlog` (locales comme distantes) et dans les tables `cdv_*` de la base.
// Aucune migration destructive n'accompagne ce retrait ; si la fonctionnalité
// revient, elle retrouvera ce qui a été produit.
//
// ⚠️ CE QUI RESTE, et pourquoi. `_kmBetween` (distance entre deux points) est
// gardée ci-dessous : `app-07` s'en sert pour trier les activités IRL par
// proximité. Elle n'a rien de spécifique au voyage — c'est de la géométrie.
// La retirer avec le reste aurait cassé le tri « le plus proche » de l'écran
// Rencontrer, sans qu'aucune erreur ne le dise (l'appel est gardé par un
// `typeof`, donc la distance serait simplement retombée à 0 partout).
// ══════════════════════════════════════════════════════════════════════════

function _kmBetween(a, b) {
  if (!a || !b) return 0;
  var R = 6371, rad = Math.PI / 180;
  var dLat = (b[0] - a[0]) * rad, dLng = (b[1] - a[1]) * rad;
  var la1 = a[0] * rad, la2 = b[0] * rad;
  var h = Math.sin(dLat / 2) * Math.sin(dLat / 2)
        + Math.sin(dLng / 2) * Math.sin(dLng / 2) * Math.cos(la1) * Math.cos(la2);
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}
