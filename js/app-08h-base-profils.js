// ---- PROFIL ----

// Un identifiant de passion n'est publiable dans `profiles.passion_id` que s'il
// existe RÉELLEMENT dans le référentiel `passions` — sinon la clé étrangère
// rejette l'upsert entier.
//
// ⚠️ Le discriminant est la LISTE BLANCHE, pas le drapeau `custom` ni le préfixe
// `custom_`. Le drapeau ne vit que dans `state.user.customPassions` et disparaît
// sur un appareil neuf (la reconstruction du boot rebâtit les profils depuis le
// jsonb `profiles.passions` sans jamais le restaurer) : s'y fier laisserait
// passer l'identifiant invalide précisément dans le cas qu'on cherche à réparer.
// Le préfixe, lui, est une liste NOIRE : il ne couvre ni « autre », ni « test »,
// ni la chaîne vide. La liste blanche rejette les quatre.
//
// ⚠️ LA DÉFINITION VIT DANS app-02, PAS ICI. Le hotfix #226 en portait une copie
// locale, bornée à `PASSIONS`. La fusion du 2026-08-31 en a fait DEUX
// déclarations top-level du même nom — et comme app-08 charge APRÈS app-02, la
// copie du hotfix gagnait par hoisting : elle aurait silencieusement dégradé la
// version d'ADR-010, qui interroge le référentiel SERVEUR en union avec le socle
// local. `npm run audit:globals` l'a attrapée. La copie est donc retirée ; le
// nom résout vers app-02, seule autorité.

// La passion principale publiée : la première VIVANTE et canonique, sinon celle
// de la passion active si elle l'est, sinon `null`. On ne substitue jamais une
// passion arbitraire — un compte n'est pas rangé dans une catégorie qu'il n'a
// pas choisie.
//
// ⚠️ CHOISIR n'est pas NORMALISER — régression mesurée au run 2342 de la CI.
// La fusion du 2026-08-31 avait remplacé cet appel par l'expression en ligne
// `optionalCanonicalPassion(première vivante)`, avec le commentaire « même effet,
// une seule règle ». C'était faux : normaliser la PREMIÈRE passion rend `null`
// dès qu'elle n'est pas canonique, alors que PARCOURIR la liste trouve la
// suivante qui l'est. Un compte portant « tricot perso » puis « yoga » publiait
// donc `passion_id: null` — il perdait son classement public alors qu'il
// possède une passion parfaitement valide. Les deux écritures sont légitimes,
// mais elles ne répondent pas à la même question : `optionalCanonicalPassion`
// répond « cette valeur-là est-elle écrivable ? », celle-ci « laquelle de mes
// passions représente ce compte ? ». La canonicité reste déléguée à app-02, donc
// le référentiel SERVEUR est bien pris en compte : une seule règle, appliquée au
// bon endroit.
//
// ⚠️ Elle préfère une passion VIVANTE, mais accepte une archivée en dernier
// recours : le champ sert la rétro-compatibilité (feed, embeds, anciens clients)
// et un compte dont toutes les passions sont rangées reste mieux classé par une
// catégorie qu'il a choisie que par `null`. L'affichage, lui, retire les
// archivées (`passionsPubliques`, app-02) : ranger reste visible côté lecture.
// ⚠️ `passion_id` NE SUIT PAS LA BASCULE, ET C'EST VOULU (ADR-010 ; relu pour
// PRO-04 le 2026-09-14). C'est la passion PRINCIPALE du compte — première
// vivante canonique — pour la rétro-compatibilité (feed, embeds, anciens
// clients) ; la passion d'ÉCRITURE est `currentProfileId`, et la vitrine
// complète est `passions`. Deux suites l'exigent (`avatar-public-stable`,
// `hotfix-profil-passion-custom`). Ce qui DOIT suivre le compte, c'est la
// liste `passions` : voir `_reconcilierVitrinePassions`.
function _passionIdPubliable(passions, prof) {
  try {
    var liste = Array.isArray(passions) ? passions : [];
    var i, repli = null;
    for (i = 0; i < liste.length; i++) {
      if (!liste[i] || !estPassionCanonique(liste[i].id)) continue;
      if (!liste[i].archived) return liste[i].id;
      if (repli === null) repli = liste[i].id;
    }
    if (prof && estPassionCanonique(prof.passion)) return prof.passion;
    return repli;
  } catch (e) {}
  return null;
}

// ══════════════════════════════════════════════════════════════════════════
// CONFLIT DE CLÉ : seule la clé PRIMAIRE de `profiles` vaut « la ligne existe »
// ══════════════════════════════════════════════════════════════════════════
// ⚠️ Traiter n'importe quel `23505` — ou pire, n'importe quel message contenant
// « duplicate » — comme un succès serait faux dès qu'une AUTRE contrainte
// d'unicité existera sur cette table. La dette D2 propose justement un index
// unique sur `username` : un conflit dessus signifierait « ce pseudo est pris »,
// PAS « ta ligne existe ». On renoncerait alors à créer une ligne dont dépendent
// cinq clés étrangères, et le compte serait incapable d'écrire quoi que ce soit.
//
// L'asymétrie décide du sens du doute : trop STRICT = on journalise une erreur
// alors que la ligne existait (sans conséquence — elle existe) ; trop LAXISTE =
// la ligne n'est jamais créée. On exige donc une PREUVE que le conflit porte
// sur `id`, et tout `23505` non prouvé est remonté comme une vraie erreur.
function _conflitClePrimaireProfiles(e) {
  if (!e || String(e.code) !== "23505") return false;
  var msg = String(e.message || "");
  var det = String(e.details || "");
  // PostgREST relaie le message PostgreSQL, qui NOMME la contrainte violée…
  if (/profiles_pkey/i.test(msg) || /profiles_pkey/i.test(det)) return true;
  // …et son `details` nomme la colonne en conflit : « Key (id)=(…) already exists. »
  if (/Key\s*\(\s*id\s*\)/i.test(det)) return true;
  return false;   // 23505 sur une autre contrainte : ce n'est PAS notre cas
}

// ══════════════════════════════════════════════════════════════════════════
// CONFIDENTIALITÉ D'UNE LIGNE CRÉÉE SANS ÉTAT LOCAL AUTORITAIRE
// ══════════════════════════════════════════════════════════════════════════
// Règle produit (Benjamin, 2026-08-31) : choix explicitement PROUVÉ → on le
// respecte ; choix absent, ambigu, ou simple valeur initiale → profil PRIVÉ.
// ⚠️ RÈGLE CHANGÉE LE 2026-11-12 (Benjamin, audit de stabilisation, STAB-04) :
// une ligne NEUVE sans choix exprimé naît PUBLIQUE. Mesuré en production le 10/11 :
// 9 profils sur 13 privés, dont 7 des 8 créés depuis septembre sans l'avoir choisi ;
// un visiteur ne lisait qu'UNE publication réelle, et ce qu'un nouvel inscrit
// publiait n'était vu de personne — l'inverse de « Découvrir → Partager ».
// CE QUI NE CHANGE PAS, et c'était le cœur du correctif P0 du 31/08 : cette valeur
// ne sert qu'à l'INSERT d'une ligne absente (`_insertProfilMinimalSiAbsent`) ; une
// ligne existante n'est jamais réécrite, donc un compte PRIVÉ ne redevient jamais
// public tout seul. Et un `isPrivate === true` local reste respecté.
//
// Depuis le 12/11, « je ne sais pas » vaut public À LA CRÉATION de la ligne, et
// seulement là. Seul un `isPrivate === true` local la fait naître privée : le
// marqueur `privacyChoisi` (posé par `saveMainProfile` quand la personne agit sur
// la case) n'est plus lu ici — un choix public n'a plus rien à prouver.
function _confidentialiteDeLaLigneMinimale(g) {
  if (g && typeof g === "object" && g.isPrivate === true) return true;  // privé : le choix se prouve lui-même
  return false;                                        // aucun choix privé exprimé → public (STAB-04)
}

// ══════════════════════════════════════════════════════════════════════════
// « INSERT IF ABSENT » ATOMIQUE  (P0 confidentialité, 2026-08-31)
// ══════════════════════════════════════════════════════════════════════════
// Garantit l'EXISTENCE de la ligne `profiles` sans toucher un seul champ si
// elle existe déjà. Utilisée quand l'état local n'est PAS autoritaire.
//
// ⚠️ PAS de `select` suivi d'un `insert`. Entre les deux, une autre session —
// ou le même appareil dans un autre onglet — peut créer la ligne, et on
// écraserait précisément ce qu'on cherche à préserver : ce serait remplacer une
// course par une autre. La seule opération sûre est celle que la BASE arbitre :
// un `insert` simple dont le conflit de clé primaire est traité comme « la
// ligne existe déjà ». C'est la sémantique `ON CONFLICT (id) DO NOTHING`,
// obtenue sans RPC ni policy nouvelle.
//
// ⚠️ On n'utilise PAS `upsert(…, { ignoreDuplicates: true })` : selon la version
// du SDK chargée, l'option peut être ignorée et l'en-tête
// `Prefer: resolution=merge-duplicates` partir à sa place — donc un ÉCRASEMENT,
// exactement ce qu'on interdit ici. `insert` a la même sémantique partout.
// Un choix concurrent et la première création avec Google partagent le même formulaire.
async function choisirIdentifiantProfil(message) {
  do {
    const saisie = await demanderTexte({ titre: "Choisir mon nom d’utilisateur", texte: message,
      placeholder: "@benjamin.rando", max: 31, libelle: "Enregistrer", annuler: "Recevoir un identifiant automatique" });
    if (saisie === null) return "";
    const handle = normaliserIdentifiant(saisie);
    message = refusIdentifiant(handle);
    if (!message) return handle;
  } while (true);
}

let _identifiantApresConsentementUid = null;

async function _insertProfilMinimalSiAbsent(uname, g) {
  if (window._recuperationMotDePasse) return false;
  var ligne = {
    id: MY_UID,
    username: uname || "Profil",
    emoji: "✨",
    color: "#8b5cf6",
    passion_id: null,          // aucune passion résoluble ; la clé étrangère accepte NULL
    passions: [],
    bio: "",
    is_private: _confidentialiteDeLaLigneMinimale(g),
    rs_links: [],
  };
  try {
    // La métadonnée suit le compte qui confirme son e-mail, même sur un autre appareil.
    // On ne l'utilise qu'à l'INSERT, jamais pour renommer un profil existant.
    if (typeof supa.auth?.getSession === "function") {
      const session = await supa.auth.getSession();
      if (session?.error || MY_UID !== ligne.id) return false;
      const user = session?.data?.session?.user;
      if (user && user.id !== ligne.id) return false;
      const choix = user?.user_metadata?.passio_signup_handle;
      if (typeof choix === "string" && !refusIdentifiant(choix)) {
        ligne.handle = choix;
      } else if (user?.app_metadata?.provider === "google" || user?.app_metadata?.provider === "apple") {
        if (!user.user_metadata?.cgu_accepted_at || consentementRequis()) {
          _identifiantApresConsentementUid = ligne.id;
          return false;
        }
        const propre = await supa.from("profiles").select("id").eq("id", ligne.id).maybeSingle();
        if (propre.error || MY_UID !== ligne.id) return false;
        if (propre.data) return true;
        const handle = await choisirIdentifiantProfil("Ton @identifiant permettra aux autres de te retrouver. Utilise 3 à 30 lettres, chiffres, points ou tirets bas.");
        if (MY_UID !== ligne.id) return false;
        if (handle) ligne.handle = handle;
      }
    }
    var r = await supa.from("profiles").insert(ligne);
    // Même filet que le chemin normal : une colonne absente (migration non
    // appliquée sur ce projet) est retirée, et l'insert retenté.
    for (var i = 0; i < 3; i++) {
      var col = ["passions", "is_private", "rs_links"][i];
      if (!r || !r.error || _conflitClePrimaireProfiles(r.error)) break;
      if (String(r.error.message || "").indexOf(col) === -1) continue;
      delete ligne[col];
      r = await supa.from("profiles").insert(ligne);
    }
    while (ligne.handle && String(r?.error?.code) === "23505" && /profiles_handle_unique|Key\s*\(handle\)/i.test((r.error.message || "") + " " + (r.error.details || ""))) {
      // Un profil créé dans un autre onglet fait foi, même si son ancien choix a été repris.
      if (MY_UID !== ligne.id) return false;
      const propre = await supa.from("profiles").select("id").eq("id", ligne.id).maybeSingle();
      if (propre.error || MY_UID !== ligne.id) return false;
      if (propre.data) return true;
      const handle = await choisirIdentifiantProfil("@" + ligne.handle + " vient d’être pris. Choisis un autre nom d’utilisateur.");
      if (MY_UID !== ligne.id) return false;
      if (handle) ligne.handle = handle;
      else delete ligne.handle;
      r = await supa.from("profiles").insert(ligne);
    }
    if (!r.error) return true;
    if (_conflitClePrimaireProfiles(r.error)) return true;   // la ligne existe : rien à faire, et surtout rien à écraser
    // Toute autre erreur est remontée explicitement — y compris un 23505 dont
    // on n'a PAS pu prouver qu'il portait sur la clé primaire.
    console.warn("profil (création minimale) :", r.error.message);
    return false;
  } catch (e) {
    console.warn("profil (création minimale) :", e && e.message);
    return false;
  }
}

// Construit la charge complète du profil public depuis l'état local.
// ⚠️ N'ÉCRIT RIEN : c'est `saveProfileExplicit` qui décide des champs qui
// partent réellement. Séparer la construction de l'écriture est ce qui permet
// à un appelant de ne publier QUE ce qu'il vient d'éditer.
function _chargeProfilComplete() {
  try {
    // ⚠️ `prof` est FACULTATIF (hotfix du 2026-08-30). Il y avait ici un
    // `if (!prof) return;` qui abandonnait TOUTE l'identité publique du compte
    // dès qu'aucune passion n'était résoluble. C'était du couplage pur : `prof`
    // n'est utilisé qu'à quatre endroits, tous en DERNIER repli, et chacun a
    // déjà un littéral de secours (« Profil », « ✨ », « #8b5cf6 », `null`).
    //
    // Ce que la garde provoquait : un compte NEUF dont la première passion est
    // personnalisée n'obtenait AUCUNE ligne `profiles` — et comme `posts`,
    // `stories`, `conv_members`, `conv_messages` et `post_comments` portent
    // toutes une clé étrangère vers `profiles(id)`, il ne pouvait plus rien
    // écrire du tout. (Un compte possédant DÉJÀ une ligne n'était pas bloqué :
    // un upsert qui échoue ne supprime pas l'existant, ses données publiques
    // restaient simplement périmées.)
    //
    // Invariant désormais tenu : tout compte authentifié pouvant utiliser
    // l'application peut obtenir une ligne `profiles`, même si aucune passion
    // canonique ni aucun ancien profil passion n'est résoluble. La seule colonne
    // vraiment obligatoire hors `id` est `username`, dont la chaîne de replis se
    // termine par un littéral : l'upsert est donc toujours constructible.
    const prof = currentProfile() || {};
    const g = state.user.general || {};

    // PSEUDO CENTRALISÉ : un seul nom public pour TOUTES les passions du compte.
    // (Avant : on publiait `prof.name` — le nom du profil-passion ACTIF — donc un
    // même compte apparaissait sous des noms différents selon la passion choisie.
    // Désormais l'identité publique = le pseudo général, et les profils-passion
    // ne sont que des catégories internes.) « Passionné »/« Profil » sont des
    // sentinelles auto-générées : on prend le 1ᵉʳ nom RÉEL disponible.
    const _isDefaultName = (n) => !n || n === "Passionné" || n === "Profil";
    const _uname = [g.username, state.user.name, prof.name].find(n => !_isDefaultName(n)) || "Profil";

    // ══════════════════════════════════════════════════════════════════════
    // ANCIENNE HEURISTIQUE — RETIRÉE (2026-08-31)
    // ══════════════════════════════════════════════════════════════════════
    // Retirer `if (!prof) return;` a débloqué la CRÉATION de la ligne — le
    // défaut que ce hotfix répare — mais a ouvert du même coup une ÉCRITURE
    // que `main` n'autorisait pas : un compte dont l'état local est VIDE
    // (connexion sur un appareil neuf, avant que la reconstruction serveur
    // n'ait peuplé `state.user.profiles`) envoyait ses REPLIS par-dessus une
    // ligne serveur existante.
    //
    // Mesuré par le run 2337 de la CI, sur deux tests indépendants :
    // `username` devenait « Profil », `is_private` devenait `false`. Ce n'est
    // PAS une course de test — c'est une perte de données publiques et une
    // régression de confidentialité : un compte privé redevenait public, en
    // silence, à la simple connexion. Neutraliser la fonction dans les tests
    // masquait le symptôme sans toucher la cause.
    //
    // L'état local n'est autoritaire que s'il porte réellement les données du
    // compte. `state.user.profiles` vide signifie « je ne sais rien », pas
    // « le compte n'a rien » — et on ne réécrit pas une identité sur une
    // ignorance. Dans ce cas l'identité SERVEUR fait foi : on garantit
    // l'EXISTENCE de la ligne, sans toucher aucun champ.
    //
    // ⚠️ Une première version aiguillait sur `state.user.profiles.length > 0`,
    // en supposant qu'un état local porteur de passions était forcément
    // autoritaire sur l'identité. C'est FAUX, et le contre-exemple est simple :
    // profil serveur PRIVÉ + passions locales non vides + `general` incomplet
    // → le compte passait pour autoritaire, `is_private: !!g.isPrivate` valait
    // `false`, et le compte redevenait public. Le défaut qu'on prétendait
    // fermer restait ouvert, sur le chemin même que l'heuristique déclarait sûr.
    //
    // L'autorité ne se DEVINE pas depuis l'état : elle vient de ce que
    // l'appelant est en train de faire. D'où trois opérations distinctes,
    // définies plus bas : `ensureProfileExists`, `saveProfileExplicit` et
    // `syncPassionsProfil`. `supaUpsertProfile` n'est plus qu'un ALIAS du mode
    // sûr — voir sa définition.

    // Liste de TOUTES les passions du compte → affichée telle quelle sur le
    // profil public. La passion principale (1ʳᵉ créée) reste dans `passion_id`
    // pour la rétro-compatibilité (feed, embeds, anciens clients).
    // Depuis le 2026-07-20 chaque passion embarque AUSSI ce qu'il faut pour
    // rendre sa carte à l'identique chez un visiteur (bio + couleur + photos).
    // Les photos ne partent que si ce sont des URLs Storage (jamais de base64,
    // le jsonb servirait alors des mégaoctets à chaque lecture de profil).
    const _httpOnly = (v) => (typeof v === "string" && /^https?:\/\//.test(v)) ? v : null;
    // ⚠️ Lot UI-8 : une passion ARCHIVÉE ne doit pas s'afficher chez les visiteurs
    // — ranger une passion et la voir rester chez les autres, c'est un archivage
    // qui n'archive rien. Mais elle est désormais PUBLIÉE quand même, marquée
    // `archived: true`, et c'est l'AFFICHAGE qui la retire (`passionsPubliques`,
    // app-02). Corrigé le 2026-08-30 : l'exclusion à la source rendait la passion
    // rangée IRRÉCUPÉRABLE. Cette colonne jsonb a en effet deux rôles — (a) la
    // liste montrée aux visiteurs et (b) la sauvegarde de MES passions, relue par
    // la reconstruction du boot (app-08 ~2140) quand un appareil neuf n'a ni état
    // local ni `user_state`. Ne publier que les vivantes vidait (b) pour servir
    // (a) : on se reconnectait sur un nouveau téléphone et la passion archivée
    // n'existait plus nulle part. « Archiver ne supprime rien » ne tenait pas.
    const _passions = (state.user.profiles || []).map(pr => {
      const pas = (typeof passionById === "function") ? passionById(pr.passion) : null;
      return {
        id: pr.passion,
        emoji: pr.emoji || (pas && pas.emoji) || "✨",
        label: pas ? pas.label : "",
        bio: pr.bio || "",
        color: pr.color || "#8b5cf6",
        photoUrl: _httpOnly(pr.photoUrl || pr.photo),
        coverUrl: _httpOnly(pr.coverUrl || pr.coverPhoto),
        // ⚠️ MARQUEUR DE REMPLISSAGE, POUR LA MÊME RAISON QUE `archived`
        // (2026-09-22). Cette colonne est la SAUVEGARDE de mes passions, relue
        // par la reconstruction du boot ; ne pas y reporter `_parDefaut`
        // BLANCHISSAIT le remplissage — il revenait en vraie passion sur un
        // appareil neuf, donnant QUATRE vivantes pour un plafond de trois et
        // ressuscitant la bulle morte que ce lot ferme. Tant que le marqueur ne
        // décidait de rien, le perdre ne coûtait rien ; il décide désormais de
        // la bulle, du plafond et de la passion d'écriture. `passionsPubliques()`
        // le retire à l'affichage, exactement comme `archived`.
        _parDefaut: !!pr._parDefaut,
        // Marqueur de rangement : lu par `passionsPubliques()` à l'affichage, et
        // par la reconstruction du boot pour restituer l'état exact du compte.
        archived: !!pr.archived,
      };
    }).filter(p => p.id);

    // ⚠️ IDENTITÉ PUBLIQUE STABLE (2026-08-30). L'emoji et la couleur publiés ici
    // sont ceux du COMPTE (`general`), jamais ceux de la passion ACTIVE. C'est la
    // même correction que le « PSEUDO CENTRALISÉ » ci-dessus, qui n'avait été
    // appliquée qu'au nom : `prof.emoji`/`prof.color` survivaient deux lignes plus
    // bas. Le défaut n'était pas cosmétique — `supaLoadPosts` reconstruit l'avatar
    // de CHAQUE publication depuis `profiles.emoji` (app-08 ~2993), pas depuis un
    // emoji figé à la publication. Basculer de passion réécrivait donc l'avatar de
    // TOUT l'historique, rétroactivement et chez tous les autres comptes : 40 posts
    // publiés en 🏍️ Moto s'affichaient en 🧘 après un passage sur Yoga. La passion
    // reste visible par publication via `posts.passion_id` ; elle ne signe plus
    // l'identité. Repli sur la passion active seulement si le compte n'a rien
    // (ancien état jamais passé par « Modifier le profil »).
    const profileData = {
      id: MY_UID,
      username: _uname,
      // ⚠️ AUCUNE PRIORITÉ NOUVELLE donnée à `general.emoji`/`general.color` —
      // exigence de Benjamin, tenue par le hotfix #226. La faire primer était une
      // fausse stabilisation, et modifiait l'identité publique de comptes existants.
      // ⚠️ En pratique ce champ n'est plus écrit après la création : seul
      // `supaSavePublicProfile` publie l'emoji, et `saveMainProfile` ne le lui
      // passe pas. `supaSavePassionState` ne prend que `passions`/`passion_id`.
      emoji: prof.emoji || "✨",
      color: prof.color || "#8b5cf6",
      // La passion « principale » (rétro-compat : feed, embeds, anciens clients)
      // doit être VIVANTE — `_passions` contient aussi les archivées.
      // Politique FACULTATIVE (ADR-010) : le profil public a une raison d'exister
      // indépendante de son classement. Aucune passion canonique résoluble →
      // `null`, plutôt que de faire rejeter TOUT l'upsert par la clé étrangère.
      passion_id: _passionIdPubliable(_passions, prof),
      passions: _passions,
      bio: g.bio || "",
      // Compte privé : les visiteurs non abonnés ne verront pas le contenu.
      is_private: !!g.isPrivate,
      // Réseaux sociaux : saisis en local depuis toujours, publiés depuis le
      // 2026-07-20 pour que le profil visité affiche les mêmes liens que le mien.
      rs_links: Array.isArray(g.rsLinks) ? g.rsLinks : [],
    };
    // Photo de profil / couverture : on ne pousse en DB que des URLs Storage
    // (jamais de base64 — quota + egress). Les colonnes sont nullables : si la
    // photo n'est pas encore uploadée, on laisse `null` (l'avatar emoji reste).
    if (typeof g.avatarPhoto === "string" && /^https?:\/\//.test(g.avatarPhoto)) profileData.avatar_url = g.avatarPhoto;
    if (typeof g.coverPhoto === "string" && /^https?:\/\//.test(g.coverPhoto)) profileData.cover_url = g.coverPhoto;

    return profileData;
  } catch (e) { console.warn("profil (construction) :", e && e.message); return null; }
}

// ══════════════════════════════════════════════════════════════════════════
// TROIS OPÉRATIONS, TROIS AUTORITÉS  (P0 confidentialité, 2026-08-31)
// ══════════════════════════════════════════════════════════════════════════
// L'autorité d'une écriture ne se DEVINE pas depuis l'état local : elle vient
// de ce que l'appelant est en train de faire. Les 21 appels de production se
// répartissent en trois familles, et douze d'entre eux — publication, message,
// commentaire, RSVP, abonnement… — ne veulent QUE garantir l'existence de la
// cible d'une clé étrangère. Ils republiaient jusqu'ici tout le profil public
// depuis l'état local : chaque message envoyé réécrivait l'identité du compte.
//
//   · ensureProfileExists()   — la ligne doit exister. N'écrit AUCUN champ.
//   · saveProfileExplicit(c)  — la personne vient d'éditer `c`. Écrit `c`, rien d'autre.
//   · syncPassionsProfil()    — la liste des passions a changé. Ne touche QUE
//                               `passions` et `passion_id` : jamais le pseudo,
//                               la bio, l'avatar ni la confidentialité.

// ── CACHE PAR UID + PROMESSE PARTAGÉE ────────────────────────────────────
// Douze appelants demandent `ensure` — publication, commentaire, message,
// RSVP, abonnement… Sans cache, chaque message enverrait un INSERT voué à
// échouer en 23505 : un aller-retour réseau et un conflit SQL par interaction.
//
// ⚠️ On ne marque JAMAIS un UID comme assuré avant le verdict Supabase. Une
// erreur réseau ne doit rien mettre en cache, sinon la ligne ne serait jamais
// créée de toute la session — et le compte, incapable d'écrire, sans reprise
// possible. Seuls un succès et un conflit de clé PRIMAIRE prouvent l'existence.
let _profilAssureUid = null;        // UID dont la ligne est CONFIRMÉE en base
let _profilAssureEnCours = null;    // { uid, p } — promesse partagée par les appels simultanés

// Appelée à la purge du compte et à tout changement d'utilisateur.
function _resetProfilAssure() { _profilAssureUid = null; _profilAssureEnCours = null; _identifiantApresConsentementUid = null; }
window._resetProfilAssure = _resetProfilAssure;

// ── LA PREUVE PEUT VENIR D'AILLEURS QUE D'UN INSERT (2026-09-09) ──────────
// Sentinelle : « HTTP 409 sur POST /rest/v1/profiles : conflit — la ligne
// existe déjà », 9 appels refusés, 3 comptes, en 24 h. Le conflit est bien
// traité (`_conflitClePrimaireProfiles` → « la ligne existe »), donc rien ne
// casse pour l'utilisateur — mais l'INSERT n'aurait jamais dû partir : `boot()`
// venait de LIRE cette même ligne, et jetait la preuve. Le premier geste de la
// session (publier, commenter, écrire, suivre…) repartait donc sur un insert
// voué au 409, une fois par session et par compte.
//
// ⚠️ Ce qui se marque ici est une PREUVE D'EXISTENCE, jamais une supposition :
// seul un `select` qui a RENDU la ligne du compte courant peut appeler cette
// fonction. Marquer sans preuve empêcherait la création pour toute la session,
// et le compte, dont cinq clés étrangères dépendent, ne pourrait plus rien
// écrire — l'asymétrie est celle de `_conflitClePrimaireProfiles` : trop strict
// = un aller-retour de trop, trop laxiste = une ligne qui n'existe jamais.
function _marquerProfilAssure(uid) {
  if (!uid) return false;
  if (typeof MY_UID === "undefined" || uid !== MY_UID) return false;  // la preuve d'un autre compte ne vaut rien ici
  _profilAssureUid = uid;
  return true;
}
window._marquerProfilAssure = _marquerProfilAssure;

// Garantit l'existence de la ligne, sans jamais modifier une ligne existante.
async function supaEnsureProfileExists() {
  // ⚠️ CETTE FONCTION N'EST PAS LA PORTE DU VISITEUR, et l'y avoir cru a coûté un
  // run rouge. Son contrat est « la ligne `profiles` de `MY_UID` existe », elle a
  // SEIZE appelants — presque tous déclenchés par un geste d'un compte réel — et
  // dix cas de `hotfix-profil-passion-custom` exigent précisément qu'elle crée la
  // ligne dans les états dégradés. Y poser la garde de compte refusait donc des
  // écritures légitimes pour fermer un défaut qui, lui, vient d'UN seul appelant :
  // le démarrage. La garde vit dans `supaInit`, à la porte que franchit un
  // visiteur sans que personne l'ait demandé.
  const uid = (typeof MY_UID !== "undefined") ? MY_UID : null;
  if (!uid) return false;
  // Changement d'utilisateur : le cache d'un autre UID ne vaut rien ici. Le
  // fait de CLÉER sur l'uid est la réinitialisation — pas besoin d'un signal.
  if (_profilAssureUid === uid) return true;
  if (_profilAssureEnCours && _profilAssureEnCours.uid === uid) return await _profilAssureEnCours.p;

  const p = (async () => {
    try {
      const g = (state && state.user && state.user.general) || {};
      const prof = (typeof currentProfile === "function" && currentProfile()) || {};
      const _def = (n) => !n || n === "Passionné" || n === "Profil";
      const uname = [g.username, state && state.user && state.user.name, prof.name].find(n => !_def(n)) || "Profil";
      return await _insertProfilMinimalSiAbsent(uname, g);
    } catch (e) { console.warn("supaEnsureProfileExists :", e && e.message); return false; }
  })();

  _profilAssureEnCours = { uid: uid, p: p };
  const ok = await p;
  if (_profilAssureEnCours && _profilAssureEnCours.p === p) _profilAssureEnCours = null;
  if (ok) _profilAssureUid = uid;   // APRÈS le verdict, jamais avant
  return ok;
}

// Champs qu'une action utilisateur peut publier. Liste BLANCHE : un champ
// inconnu est refusé et signalé, jamais écrit « au cas où ».
const _CHAMPS_PROFIL_PUBLIABLES = ["username", "handle", "bio", "emoji", "color", "avatar_url", "cover_url", "rs_links", "is_private"];

// ⚠️ L'AUTORITÉ EST AUSSI CHAMP PAR CHAMP. Qu'une action soit explicite ne rend
// pas tous ses champs autoritaires : `onbFinish` est une sauvegarde délibérée du
// pseudo, de la bio et des passions — mais l'onboarding ne propose AUCUN contrôle
// de confidentialité, donc il n'a rien à dire sur `is_private`. Écrire `false`
// « parce qu'on enregistre » rendrait public un compte que la ligne minimale
// avait justement créé privé.
function _choixConfidentialiteProuve() {
  try {
    const g = (state && state.user && state.user.general) || {};
    return g.privacyChoisi === true;
  } catch (e) { return false; }
}

// Écrit UNIQUEMENT les champs passés, et seulement ceux de la liste blanche.
// La ligne est garantie d'exister d'abord : un `update` sur une ligne absente
// toucherait 0 ligne, et le SDK ne lève pas.
async function supaSavePublicProfile(champs, refus) {
  try {
    if (!champs || typeof champs !== "object") return true;
    let charge = {};
    for (const k of Object.keys(champs)) {
      if (_CHAMPS_PROFIL_PUBLIABLES.indexOf(k) === -1) {
        console.warn("profil : champ non publiable ignoré — " + k);
        continue;
      }
      charge[k] = champs[k];
    }
    // La confidentialité n'est écrite qu'avec une PREUVE de choix.
    if ("is_private" in charge && !_choixConfidentialiteProuve()) {
      console.warn("profil : `is_private` non écrit — aucun choix de confidentialité prouvé");
      delete charge.is_private;
    }
    if (!Object.keys(charge).length) return true;
    await supaEnsureProfileExists();
    let res = await supa.from("profiles").update(charge).eq("id", MY_UID).select("id");
    // Même filet qu'avant : une colonne absente en base (migration non
    // appliquée) est retirée, et l'écriture retentée — plutôt que de perdre
    // TOUT l'enregistrement pour une seule colonne manquante.
    for (const col of ["passions", "is_private", "rs_links", "avatar_url", "cover_url"]) {
      if (!res || !res.error) break;
      if (String(res.error.message || "").indexOf(col) === -1) continue;
      delete charge[col];
      if (!Object.keys(charge).length) return true;
      res = await supa.from("profiles").update(charge).eq("id", MY_UID).select("id");
    }
    // ⚠️ CONFIDENTIALITÉ : `is_private` peut voyager ici. Un refus RLS ne lève
    // pas — sans verdict, un compte resterait PUBLIC en base pendant que
    // l'utilisateur voit le cadenas à l'écran.
    if (refus && res?.error) refus.code = res.error.code;
    return _writeVerdict(res, { expectRows: true, label: "profil (enregistrement)" }).ok;
  } catch (e) { console.warn("profil (enregistrement) :", e && e.message); return false; }
}

// La liste des passions a changé (création, archivage, restauration,
// suppression, changement de passion active). RIEN d'autre ne part : ni pseudo,
// ni bio, ni avatar, ni couverture, ni confidentialité.
// Empreinte de ce que la vitrine doit montrer : passions (id + rangement) et
// passion active. Comparée à la dernière publication RÉUSSIE pour ne pousser
// que ce qui a changé.
function _empreinteVitrine() {
  try {
    var prof = currentProfile() || {};
    var l = (state.user.profiles || []).map(function (p) { return (p.passion || "") + (p.archived ? "(A)" : ""); });
    return l.join(",") + "|" + (prof.passion || "");
  } catch (e) { return ""; }
}
// ⚠️ LA VITRINE SE RÉCONCILIE AU DÉMARRAGE (PRO-04, 2026-09-14). Elle n'était
// publiée qu'aux gestes (ajout, archivage, bascule) : un geste dont la
// publication a échoué — réseau, session — ou fait sur un appareil qui n'a
// pas publié laissait `profiles.passions` en retard sur `user_state` pour
// toujours (mesuré : 25 passions dans l'état, 16 dans la vitrine). Une fois
// l'état du compte chargé, si l'empreinte diffère de la dernière publiée, on
// republie. Compte réel seulement ; quelques essais, jamais en boucle.
function _reconcilierVitrinePassions(essai) {
  essai = essai || 0;
  try {
    if (!window._supaReal || !(typeof _uidEstUnCompte === "function" && _uidEstUnCompte())) return;
    // Récupération sur un navigateur déjà occupé (audit 2026-11-06) : l'adoption est
    // différée, l'état local peut être celui d'un AUTRE compte. Même garde que `user_state`.
    if (!window._etatCompteCharge) { if (essai < 6) setTimeout(function () { _reconcilierVitrinePassions(essai + 1); }, 5000); return; }
    if (typeof _peutPousserEtat === "function" && !_peutPousserEtat()) return;
    var cle = "passio_vitrine_publiee_v1";
    var attendue = _empreinteVitrine();
    var publiee = null;
    try { publiee = localStorage.getItem(cle); } catch (e) {}
    if (!attendue || publiee === MY_UID + ":" + attendue) return;
    supaSavePassionState().then(function (ok) {
      // PRO-04 : `supaSavePassionState` a déjà mémorisé l'empreinte ENVOYÉE ; si
      // l'état a bougé pendant l'aller-retour, la prochaine réconciliation le voit.
      if (!ok) { try { if (typeof diagLog === "function") diagLog("vitrine passions non réconciliée"); } catch (e) {} }
      else if (_empreinteVitrine() !== attendue) { try { if (typeof diagLog === "function") diagLog("vitrine passions : état modifié pendant la publication, republication au prochain tour"); } catch (e) {} }
    }).catch(function () {});
  } catch (e) {}
}
if (!window._reconciliationVitrineArmee) {
  window._reconciliationVitrineArmee = true;
  try { setTimeout(function () { _reconcilierVitrinePassions(0); }, 7000); } catch (e) {}
}

// ⚠️ UNE SEULE ÉCRITURE DE LA VITRINE EN VOL (2026-11-01, audit du lancement
// gratuit). Chaque ajout de passion appelle `supaSavePassionState`, qui envoie
// la liste COMPLÈTE lue au moment de partir. En rafale — l'onboarding attache
// jusqu'à sept passions d'un coup depuis que le plafond de trois est levé — les
// écritures partaient en parallèle et la dernière ARRIVÉE gagnait : parfois la
// plus courte, jusqu'à la réconciliation du démarrage suivant.
// Désormais : une écriture à la fois ; les appels qui arrivent pendant qu'une
// écriture attend son tour s'y fondent, et elle lit l'état AU MOMENT DE PARTIR
// (donc le plus récent). Chaque appelant reçoit le verdict de l'écriture qui
// porte son état. Une écriture bloquée ne retient pas la file plus de 20 s.
// Verrou : `tests/e2e/lancement-gratuit.spec.js` ⑥.
var _vitrineEnVol = null;       // promesse de l'écriture en cours
var _vitrineEnAttente = null;   // { promesse } de l'écriture qui attend son tour
function supaSavePassionState() {
  if (_vitrineEnAttente) return _vitrineEnAttente.promesse;
  const precedente = _vitrineEnVol;
  const tour = {};
  _vitrineEnAttente = tour;
  tour.promesse = (async function () {
    // Laisse finir la rafale synchrone en cours : ses appels se fondent ici.
    await null;
    if (precedente) {
      await Promise.race([
        precedente.then(function () {}, function () {}),
        new Promise(function (r) { setTimeout(r, 20000); }),
      ]);
    }
    if (_vitrineEnAttente === tour) _vitrineEnAttente = null;
    _vitrineEnVol = tour.promesse;
    try { return await _supaSavePassionStateMaintenant(); }
    finally { if (_vitrineEnVol === tour.promesse) _vitrineEnVol = null; }
  })();
  return tour.promesse;
}

async function _supaSavePassionStateMaintenant() {
  try {
    if (typeof _peutPousserEtat === "function" && !_peutPousserEtat()) return false;
    const charge = _chargeProfilComplete();
    if (!charge) return false;
    // ⚠️ PRO-04 (contre-revue Astra, 2026-09-15) : l'empreinte mémorisée après
    // le succès doit être celle de l'état ENVOYÉ, pas de l'état au moment de la
    // réponse. Une passion ajoutée pendant l'aller-retour (A envoyé, état devenu
    // B) faisait mémoriser B comme publié : jamais republié, vitrine en retard
    // pour toujours — la course que la réconciliation au boot devait fermer.
    const empreinteEnvoyee = _empreinteVitrine();
    await supaEnsureProfileExists();
    // `passion_id` est déjà normalisé par `_passionIdPubliable` dans le
    // constructeur : une passion hors référentiel devient `null` plutôt que de
    // faire rejeter l'écriture en 23503.
    let corps = { passions: charge.passions, passion_id: charge.passion_id };
    let res = await supa.from("profiles").update(corps).eq("id", MY_UID).select("id");
    if (res && res.error && String(res.error.message || "").indexOf("passions") !== -1) {
      delete corps.passions;
      res = await supa.from("profiles").update(corps).eq("id", MY_UID).select("id");
    }
    const ok = _writeVerdict(res, { expectRows: true, label: "profil (passions)" }).ok;
    // Le miroir normalisé ne conditionne RIEN : il suit l'écriture qui fait
    // autorité, et son échec n'invalide jamais le verdict.
    if (ok) { try { await supaMiroirUserPassions(); } catch (e) {} }
    // Empreinte de la dernière publication réussie (réconciliation au boot).
    if (ok) { try { localStorage.setItem("passio_vitrine_publiee_v1", MY_UID + ":" + empreinteEnvoyee); } catch (e) {} }
    return ok;
  } catch (e) { console.warn("profil (passions) :", e && e.message); return false; }
}

// ══════════════════════════════════════════════════════════════════════════
// MIROIR NORMALISÉ `user_passions` (lot flat_passions_v1)
// ──────────────────────────────────────────────────────────────────────────
// ⚠️ `profiles.passions` (jsonb) RESTE LA SOURCE DE VÉRITÉ, et c'est ce qui rend
// le retour arrière sûr : rien ne LIT `user_passions` aujourd'hui. On écrit à
// côté, pour que la table soit peuplée le jour où on basculera la lecture — une
// bascule sur une table vide perdrait les passions de tout le monde.
//
// ⚠️ LA MIGRATION N'EST PAS APPLIQUÉE EN PRODUCTION. Ce chemin doit donc être
// INERTE aujourd'hui, et surtout SILENCIEUX : sans le sondage ci-dessous, chaque
// enregistrement de passion produirait une erreur PostgREST, à chaque geste, sur
// tous les comptes. On sonde UNE fois par session et on se désarme.
//
// ⚠️ ON NE FAIT PAS CONFIANCE À UN IDENTIFIANT LOCAL. `user_passions.passion_id`
// porte une clé étrangère vers `public.passions` : un identifiant absent du
// référentiel SERVEUR ferait rejeter l'écriture en 23503. `estPassionCanonique`
// est la seule autorité, la même qu'au Studio.
// ══════════════════════════════════════════════════════════════════════════
let _userPassionsDispo = null;      // null = pas encore sondé · false = table absente

function _miroirTableAbsente(e) {
  if (!e) return false;
  const code = String(e.code || "");
  // PGRST205 : PostgREST ne connaît pas la table (schéma non rechargé ou absente).
  // 42P01 : PostgreSQL, « relation inexistante ». 42501 : la table existe mais
  // aucune policy ne laisse écrire — se réarmer à chaque geste n'y changerait rien.
  if (code === "PGRST205" || code === "42P01" || code === "42501") return true;
  const msg = String(e.message || "") + " " + String(e.details || "");
  return /user_passions/.test(msg) && /(does not exist|not find|schema cache)/i.test(msg);
}

async function supaMiroirUserPassions() {
  try {
    if (_userPassionsDispo === false) return false;
    if (typeof MY_UID === "undefined" || !MY_UID) return false;
    if (typeof supa === "undefined" || !supa || !window._supaReal) return false;

    const profils = (state && state.user && state.user.profiles) || [];
    const vus = {};
    const lignes = [];
    for (let i = 0; i < profils.length; i++) {
      const pr = profils[i];
      const pid = pr && pr.passion;
      // Slug strict : ces valeurs partent dans un filtre PostgREST `in.(…)`
      // plus bas, où une virgule ou une parenthèse changerait la requête.
      if (!pid || vus[pid] || !/^[a-z0-9_-]+$/i.test(pid)) continue;
      if (typeof estPassionCanonique === "function" && !estPassionCanonique(pid)) continue;
      vus[pid] = 1;
      lignes.push({ user_id: MY_UID, passion_id: pid, position: lignes.length, archived: !!pr.archived });
    }

    if (lignes.length) {
      const { error } = await supa.from("user_passions")
        .upsert(lignes, { onConflict: "user_id,passion_id" });
      if (error) {
        if (_miroirTableAbsente(error)) {
          _userPassionsDispo = false;
          if (typeof diagLog === "function") diagLog("user_passions absente — miroir désarmé pour la session");
          return false;
        }
        // ⚠️ On LIT l'erreur et on la journalise. Un refus RLS ne LÈVE PAS côté
        // SDK : sans cette lecture, l'écriture paraîtrait réussie et la table
        // resterait vide sans que personne ne le sache.
        if (typeof diagLog === "function") diagLog("user_passions upsert " + (error.message || error.code));
        return false;
      }
      _userPassionsDispo = true;
    }

    // Retrait de ce qui n'est plus là. Sans cette passe, une passion supprimée
    // sur cet appareil survivrait indéfiniment dans le miroir.
    let req = supa.from("user_passions").delete().eq("user_id", MY_UID);
    if (lignes.length) req = req.not("passion_id", "in", "(" + lignes.map(function (l) { return l.passion_id; }).join(",") + ")");
    const res = await req;
    if (res && res.error) {
      if (_miroirTableAbsente(res.error)) { _userPassionsDispo = false; return false; }
      if (typeof diagLog === "function") diagLog("user_passions delete " + (res.error.message || res.error.code));
      return false;
    }
    if (_userPassionsDispo === null) _userPassionsDispo = true;
    return true;
  } catch (e) {
    if (typeof diagLog === "function") diagLog("user_passions " + (e && e.message));
    return false;
  }
}

// ══════════════════════════════════════════════════════════════════════════
// HYDRATATION DE LA CONFIDENTIALITÉ DEPUIS LE SERVEUR  (2026-08-31)
// ══════════════════════════════════════════════════════════════════════════
// ⚠️ L'application ne relisait JAMAIS `is_private` : aucune de ses requêtes
// `profiles` ne sélectionnait cette colonne. L'état local en était donc la
// seule source — et il peut être faux.
//
// Le défaut que ça produit, depuis que `ensure` crée une ligne PRIVÉE : sur un
// appareil neuf, `general.isPrivate` vaut `undefined`, la case « Compte privé »
// s'affiche DÉCOCHÉE, et le compte paraît public alors qu'il est privé. Pire :
// pour le rendre réellement public il faudrait cocher, enregistrer, décocher,
// enregistrer — deux allers-retours pour un seul geste attendu.
//
// On lit donc la valeur serveur et on aligne l'état local dessus.
// ⚠️ L'hydratation ne pose PAS `privacyChoisi` : une valeur en base est un
// FAIT, pas la preuve d'un choix de la personne. Seule une interaction réelle
// avec le contrôle vaut preuve.
async function supaHydraterConfidentialite() {
  try {
    if (typeof MY_UID === "undefined" || !MY_UID) return null;
    if (typeof supa === "undefined" || !supa || !window._supaReal) return null;
    const { data, error } = await supa.from("profiles").select("is_private").eq("id", MY_UID).maybeSingle();
    if (error || !data) return null;
    if (!state.user.general) state.user.general = {};
    state.user.general.isPrivate = !!data.is_private;
    try { saveState(); } catch (e) {}
    return !!data.is_private;
  } catch (e) { return null; }
}

// ⚠️ ALIAS DE COMPATIBILITÉ, volontairement aligné sur le mode le PLUS SÛR.
// `supaUpsertProfile` reste appelée par des tests et par du code que ce hotfix
// ne réécrit pas. En la faisant pointer sur `ensureProfileExists`, tout appel
// non classé échoue du bon côté : il garantit l'existence de la ligne et ne
// peut écraser aucune donnée publique. Un appelant qui veut vraiment écrire
// doit le DIRE, en appelant `saveProfileExplicit`.
async function supaUpsertProfile() { return await supaEnsureProfileExists(); }

