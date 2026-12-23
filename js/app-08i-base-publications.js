// ---- DIAGNOSTIC ----
// ⚠️ Cette DÉFINITION doit exister tant que des appels diagLog() vivent dans le
// code (supaLoadPosts, publishPost…). Le retrait du panneau debug (commit du
// 2026-06-26) avait supprimé la fonction avec le panneau : chaque mapping de
// supaLoadPosts levait une ReferenceError avalée par son catch → le fil réseau
// était VIDE pour tous les comptes. Version minimale sans panneau : buffer
// window._diagLogs (lu par le panneau de diag d'emoji-misc) + console en debug.
// ⚠️ ELLE NE PRENAIT QU'UN ARGUMENT, ET HUIT APPELS EN PASSAIENT DEUX (2026-09-20).
// `diagLog("vlive_filet", e && e.message)` jetait le message d'erreur EN
// SILENCE : la trace ne portait que l'étiquette, donc un filet en panne était
// indiscernable d'un filet au calme — et la Sentinelle ne voit que ce qui est
// journalisé. Corriger les huit appelants aurait laissé le neuvième refaire la
// faute : **c'est l'autorité qui accepte le reste**, en le joignant.
function diagLog(msg) {
  try {
    if (!window._diagLogs) window._diagLogs = [];
    for (var i = 1; i < arguments.length; i++) {
      if (arguments[i] !== undefined && arguments[i] !== null && arguments[i] !== "") msg += " · " + arguments[i];
    }
    window._diagLogs.push(`[${new Date().toLocaleTimeString()}] ${msg}`);
    if (window._diagLogs.length > 100) window._diagLogs.shift();
    if (window.PASSIO_DEBUG) console.log("[DIAG]", msg);
  } catch(e) {}
}


// ---- POSTS ----
// ⚠️ Il y avait ici une ANCIENNE définition de supaUploadMedia (signature
// `(dataUrl, postId, type)`, buckets "media"/"storage" inexistants) écrasée par
// hoisting par la vraie plus bas (`(postId, folder, base64Data, mediaType)`,
// bucket "content"). Supprimée le 2026-07-15 — elle avait cassé l'upload des
// photos de profil-passion (appelant resté sur l'ancienne signature, corrigé
// dans app-06). Détecteur : npm run audit:globals.

// ===== PUBLICATION AVEC RETRY AUTOMATIQUE =====
// ===== SYSTÈME DE PUBLICATION FIABLE MULTI-APPAREILS =====
// TIMEOUT COURT: Supabase répond ou on considère que c'est un problème réseau

// ⚠️ UNE MISE À JOUR ATTEND CET ENVOI, s'il porte un média (pwa-detect.js). Un texte
// n'a rien à perdre : il est dans `userPosts` et repart seul au démarrage suivant.
async function supaPublishPostWithRetry(post, maxRetries = 2) {
  const fin = _publicationPorteUnMedia(post) ? _envoiCommence() : null;
  try { return await _publierAvecEssais(post, maxRetries); }
  finally { if (fin) fin(); }
}
async function _publierAvecEssais(post, maxRetries) {
  var _pmpCompte=passioMediaProteges.capture();
  // ⚠️ `isReel`, PAS `is_reel` SEUL (2026-11-27). `is_reel` est le nom de la
  // COLONNE : tout objet qui arrive ici porte la forme LOCALE `isReel` (éditeur,
  // Studio, file de renvoi — même une ligne relue du serveur est re-mappée). Le
  // test sur `post.is_reel` était donc toujours faux : chaque bobine se comptait
  // `publish_post`, et le contrat `publish_reel` ne jugeait rien. UN booléen, lu
  // aussi par l'INSERT plus bas : le libellé dit ce que la ligne écrit.
  var _estBobine = !!(post && (post.isReel || post.is_reel));
  // ⚠️ `pid`, PAS `passion` (2026-09-18) : la clé « passion » percute DENY_KEY
  // (/pass/) et était JETÉE en silence par scrubMeta — le pilotage ne pouvait
  // pas regrouper les publications par passion. Même valeur, nom neutre.
  try { window.tel && tel.action(_estBobine ? "publish_reel" : "publish_post", { pid: post && post.passion, postId: post && post.id }); } catch (e) {}
  // Traçage bout-en-bout : chaîne « handler → publication enregistrée ». On confirme
  // via un « saved » explicite au VRAI résultat (l'upload + insert peut échouer/retry).
  var _pubCid = null;
  try { if (window.tel && tel.flowStart) _pubCid = tel.flowStart(_estBobine ? "publish_reel" : "publish_post", { postId: post && post.id, pid: post && post.passion }); } catch (e) {}
  function _pubDone(ok) {
    if(!passioMediaProteges.courant(_pmpCompte))return false;
    try { if (_pubCid && window.tel) { tel.step(_pubCid, "saved", ok ? "ok" : "error"); tel.flowEnd(_pubCid, ok ? "ok" : "error"); _pubCid = null; } } catch (e) {}
    try { _verdictPublication(post, ok); } catch (e) {}
    // Les comptes mentionnés (« @Nom ») sont prévenus par le SERVEUR, une fois la
    // publication EN BASE — `notifier_mentions` exige qu'elle existe et les nomme
    // (js/mentions-publications.js, 2026-12-12). Les quatre producteurs passent ici.
    if (ok === true) { try { if (window.PassioMentions) PassioMentions.apresPublication(post); } catch (e) {} }
    // Pages pro (2026-12-17) : « publiée en tant que » une page — l'attribution
    // part une fois la publication EN BASE (js/pages-pro.js).
    if (ok === true) { try { if (window.PassioPages) PassioPages.apresPublication(post); } catch (e) {} }
    return ok;
  }
  // ── Politique `posts` : la passion est OBLIGATOIRE (ADR-010) ─────────────
  // Le garde est ICI, au point d'écriture central, parce que QUATRE producteurs
  // y aboutissent — Studio (`publishPost`), bobine (`mePublish`), partage
  // d'événement et repartages — et qu'un garde par producteur en aurait manqué
  // un. Il s'exécute AVANT toute requête : ni upload de média, ni insert.
  //
  // ⚠️ On BLOQUE, on ne substitue pas. Une valeur non canonique fait rejeter
  // l'insert par `posts_passion_fk` (23503) : l'utilisateur voyait alors
  // « connexion lente » pour une erreur de DONNÉES et réessayait indéfiniment
  // (docs/PASSION_PERSONNALISEE_FK_2026-08-30.md §3). La substitution
  // appartient aux producteurs, qui seuls savent quel geste vient d'être fait.
  window._passioEchecPublication = null;
  const _clsPassion = requiredCanonicalPassion(post && post.passion);
  if (!_clsPassion.ok) {
    window._passioEchecPublication = (_clsPassion.motif === "null") ? "passion_absente" : "passion_inconnue";
    console.warn("publication refusée — passion « " + (post && post.passion) + " » : " + _clsPassion.motif);
    return _pubDone(false);
  }

  // S'assurer que le profil existe en DB avant de publier
  // (le JOIN profiles!author_id retourne null sinon → pas de nom d'auteur)
  try { await supaEnsureProfileExists(); } catch(e) {}

  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      if(!passioMediaProteges.courant(_pmpCompte)||!_pmpCompte.uid)return false;
      const mediaProtege=await passioMediaProteges.envoyer("posts",post);
      const mediaUrl=mediaProtege?mediaProtege.reference:null;
      if(!passioMediaProteges.courant(_pmpCompte))return false;

      // ⚠️ La construction du blob jsonb `vlog` a été retirée avec le Carnet de
      // voyage (§6) : plus aucun chemin ne produit une publication de ce type.
      // La COLONNE `vlog` reste en base et les carnets déjà publiés la gardent —
      // ce retrait ne touche pas une seule ligne existante.

      // STEP 2: Créer le post
      const postData = {
        id: post.id,
        author_id: _pmpCompte.uid,
        passion_id: _clsPassion.valeur,
        mood: post.mood || "all",
        content: (post.text && !post.text.startsWith("data:")) ? post.text : (post.text?.startsWith("data:") ? "" : ""),
        // ✅ NE JAMAIS stocker du base64 en DB — seulement des URLs Supabase Storage
        media_url: (mediaUrl && !mediaUrl.startsWith("data:")) ? mediaUrl : null,
        created_at: new Date(post.createdAt).toISOString(),
        is_reel: _estBobine, // bobine → Bobines (exclu du feed)
        ...(post.overlays && post.overlays.length ? { overlays: post.overlays } : {}),
        // 🔄 Ajouter les champs de repost si applicable
        ...(post.sharedReel && { shared_from_post_id: post.sharedReel }),
        // Une carte d'activité porte son snapshot sans republication de post
        // (donc sans sharedReel / shared_from_post_id). Le conserver aussi.
        ...(post.sharedReelData && (post.sharedReel || post.sharedReelData.kind === "event") ? {shared_data:JSON.stringify(post.sharedReelData)} : mediaProtege ?
          {shared_data:{passio_media:{protocol:1,type:post.type,poster:mediaProtege.poster}}} : {}),
        // Album d'événement : le post remonte sur la fiche de l'événement.
        ...(post.eventId ? { event_id: post.eventId } : {}),
      };

      // Timeout d'insert : l'ancien 3 s était trop court juste après un gros upload
      // (connexion encore saturée) → la ligne n'était jamais créée alors que la
      // vidéo, elle, était bien sur Storage (bobines orphelines constatées en prod).
      const { data, error, status } = await passioMediaProteges.avecSession(async function(c){
        return supa.from("posts").insert([postData]).select("id,author_id,media_url").abortSignal(c.signal);
      });
      if(!passioMediaProteges.courant(_pmpCompte))return false;
      // ⚠️ 401 = JETON ABSENT OU INVALIDE (PGRST301/302/303, ou rôle anon) : la
      // session est morte, pas le réseau. Réessayer est un 401 certain, et
      // chaque essai est une alerte « Action en échec » au pilotage (5 pour 1
      // clic, mesuré le 2026-09-21). Si aucune session vivante ne peut être
      // rétablie, on POSE le mode session expirée (app-02) : le gate refuse le
      // clic suivant en le disant, le rejeu s'arrête, la publication RESTE en
      // attente et repart après la reconnexion.
      if (error && (status === 401 || /^PGRST30[123]$/.test(String(error.code || ""))) && _uidEstUnCompte()) {
        let vivante = false;
        try { const r = await supa.auth.getSession(); vivante = !!(r && r.data && r.data.session); } catch (e2) {}
        if (!vivante) {
          try { if (typeof poserSessionExpiree === "function") poserSessionExpiree("401_publication"); } catch (e2) {}
          console.warn("publication refusée : session expirée (401)");
          return _pubDone(false);
        }
      }
      // Colonne `event_id` absente (migration IRL v2 non appliquée) → réessayer
      // sans le rattachement à l'événement plutôt que de perdre le post.
      if (error && postData.event_id && /event_id/.test(error.message || "")) {
        delete postData.event_id;
        const retry = await passioMediaProteges.avecSession(async function(c){return supa.from("posts").insert([postData]).select("id,author_id,media_url").abortSignal(c.signal);});
        if (!retry.error || String(retry.error.code) === "23505") {
          const confirme=await passioMediaProteges.verifierParent("posts",postData,retry);
          if(confirme)passioMediaProteges.appliquerEnvoi(post,mediaProtege);return _pubDone(confirme);
        }
        throw retry.error;
      }
      // Clé dupliquée = un insert précédent (timeout côté client) a en fait réussi
      // côté serveur → le post existe, c'est un succès.
      if (error && error.code === "23505") {
        const confirme=await passioMediaProteges.verifierParent("posts",postData,{error:error});
        if(confirme)passioMediaProteges.appliquerEnvoi(post,mediaProtege);return _pubDone(confirme);
      }
      if (error) throw error;
      const confirme=await passioMediaProteges.verifierParent("posts",postData,{data:data});
      if(confirme)passioMediaProteges.appliquerEnvoi(post,mediaProtege);return _pubDone(confirme);

    } catch (e) {
      // 23503 = clé étrangère. Erreur de DONNÉES, donc définitive : la réessayer
      // ne fait que retarder le même refus, et — pour une bobine — relance une
      // boucle de 8 essais espacés de 45 s qui ne pouvait pas aboutir.
      if (e && (String(e.code) === "23503" || /foreign key/i.test(e.message || ""))) {
        window._passioEchecPublication = "passion_inconnue";
        console.warn("publication refusée par la clé étrangère :", e.message || e);
        return _pubDone(false);
      }
      // PT409 = identifiant déjà porté par une autre publication, activité, commentaire ou
      // fil (déclencheur zz_identifiant_sans_homonyme, 2026-11-22). Définitif aussi : le
      // rejouer toutes les 45 s ne changerait rien. La publication est marquée « refusée ».
      if (e && String(e.code) === "PT409") {
        window._passioEchecPublication = "identifiant_pris";
        console.warn("publication refusée : identifiant déjà utilisé :", e.message || e);
        return _pubDone(false);
      }
      if (attempt === maxRetries) return _pubDone(false);

      // Attendre avant retry
      await new Promise(resolve => setTimeout(resolve, 1000));
    }
  }

  return _pubDone(false);
}






// Redimensionne une image base64 AVANT upload : max 1600 px (grand côté),
// ré-encodée JPEG 0.85 (PNG conservé pour la transparence, GIF non touché pour
// l'animation). Une photo de galerie moderne fait 3-8 Mo → ÷5-10 en stockage
// Supabase + data mobile (envoi ET affichage du fil chez tous les lecteurs),
// rendu identique dans l'app. La compression vidéo 720p existe déjà (media editor).
const _UPLOAD_MAX_DIM = 2048;
function _downscaleImageForUpload(dataUrl) {
  return new Promise(function (resolve) {
    try {
      if (!/^data:image\/(jpeg|jpg|png|webp)/i.test(dataUrl)) { resolve(dataUrl); return; }
      var img = new Image();
      img.onload = function () {
        try {
          var w = img.naturalWidth, h = img.naturalHeight;
          var scale = _UPLOAD_MAX_DIM / Math.max(w, h);
          if (!w || !h || scale >= 1) { resolve(dataUrl); return; }
          var c = document.createElement("canvas");
          c.width = Math.round(w * scale); c.height = Math.round(h * scale);
          c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
          // ⚠️ Le format de sortie doit préserver la TRANSPARENCE. Un WebP à fond
          // transparent ré-encodé en JPEG ressort avec un fond noir : le logo ou
          // le badge de la personne est abîmé sans que rien ne le signale. PNG et
          // WebP gardent donc leur format ; seul le reste passe en JPEG.
          var estPng  = dataUrl.indexOf("data:image/png") === 0;
          var estWebp = dataUrl.indexOf("data:image/webp") === 0;
          var format = estPng ? "image/png" : (estWebp ? "image/webp" : "image/jpeg");
          var out = c.toDataURL(format, 0.88);
          // Repli : si le navigateur ne sait pas encoder ce format, toDataURL rend
          // silencieusement du PNG. On garde alors l'original plutôt qu'un fichier
          // dont le type ne correspond plus à ce qu'on croit envoyer.
          if (out.indexOf("data:" + format) !== 0) { resolve(dataUrl); return; }
          // Garde-fou : si le ré-encodage grossit (rare), on garde l'original.
          resolve(out.length < dataUrl.length ? out : dataUrl);
        } catch (e) { resolve(dataUrl); }
      };
      img.onerror = function () { resolve(dataUrl); };
      img.src = dataUrl;
    } catch (e) { resolve(dataUrl); }
  });
}

// ── Version légère d'une photo de publication (2026-09-21) ─────────────────
// Même image, 720 px de large au plus (jamais agrandie), WebP quand le
// navigateur sait l'encoder (transparence conservée), sinon JPEG — ou PNG si la
// source est PNG (transparence). L'orientation EXIF est appliquée par le
// décodeur du navigateur (`image-orientation: from-image`, comme pour
// `_downscaleImageForUpload`), donc la légère est droite comme la grande.
// Rend null quand il n'y a rien à gagner (GIF animé, encodage impossible,
// résultat qui ne fait pas économiser au moins 15 % de l'original) : l'appelant
// garde alors la seule grande, sans marqueur — le chemin d'avant.
// ⚠️ Une image DÉJÀ ≤ 720 px n'est pas exclue : mesuré sur la production, une
// story 720×720 JPEG pèse 46 à 74 Ko là où son ré-encodage en pèse ~15 — la
// largeur n'est qu'une des deux raisons d'être lourd, le format est l'autre.
// 0,8 → 0,75 le 2026-11-09 : mesuré sur cinq photos de la production ré-encodées
// à 720 px (libwebp, le même encodeur que le canvas), −15 % d'octets ; au-delà
// (0,72 : −17 %, 0,70 : −19 %) le gain plafonne. L'image est la première
// dépense de sortie d'un réseau social.
const IMAGE_LEGERE_QUALITE_WEBP = 0.75;
const IMAGE_LEGERE_QUALITE_JPEG = 0.82;
const IMAGE_LEGERE_GAIN_MIN = 0.15;
// Un AVATAR (le compte, une passion) ne s'affiche jamais à plus de 176 px CSS :
// sa légère fait 352 px (2×), pas 720 — elle se charge à chaque publication et à
// chaque commentaire de son auteur. Le marqueur du nom reste `.v720` : il dit
// « version d'affichage », c'est lui que reconnaissent `estImageLegere`,
// `imageGrande` et `cheminsImageStorage`.
const IMAGE_LEGERE_LARGEUR_AVATAR = 352;
const DOSSIERS_AVATAR = ["avatars", "passion_photos"];
function _imageLegerePourFil(dataUrl, largeurMax) {
  return new Promise(function (resolve) {
    try {
      if (!/^data:image\/(jpeg|jpg|png|webp)/i.test(dataUrl)) { resolve(null); return; }
      var largeurCible = (typeof largeurMax === "number" && largeurMax > 0) ? largeurMax
        : ((typeof IMAGE_LEGERE_LARGEUR === "number") ? IMAGE_LEGERE_LARGEUR : 720);
      var img = new Image();
      img.onload = function () {
        try {
          var w = img.naturalWidth, h = img.naturalHeight;
          if (!w || !h) { resolve(null); return; }
          var scale = Math.min(1, largeurCible / w); // jamais agrandie
          var c = document.createElement("canvas");
          c.width = Math.max(1, Math.round(w * scale)); c.height = Math.max(1, Math.round(h * scale));
          c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
          var estPng = dataUrl.indexOf("data:image/png") === 0;
          // WebP d'abord : plus léger, et il garde la transparence d'un PNG.
          var out = c.toDataURL("image/webp", IMAGE_LEGERE_QUALITE_WEBP), format = "webp";
          if (out.indexOf("data:image/webp") !== 0) {
            format = estPng ? "png" : "jpeg";
            out = estPng ? c.toDataURL("image/png") : c.toDataURL("image/jpeg", IMAGE_LEGERE_QUALITE_JPEG);
            if (out.indexOf("data:image/" + format) !== 0) { resolve(null); return; }
          }
          if (out.length > dataUrl.length * (1 - IMAGE_LEGERE_GAIN_MIN)) { resolve(null); return; } // rien à gagner
          resolve({ dataUrl: out, format: format, largeur: c.width, hauteur: c.height });
        } catch (e) { resolve(null); }
      };
      img.onerror = function () { resolve(null); };
      img.src = dataUrl;
    } catch (e) { resolve(null); }
  });
}
// Chemin Storage de la légère à côté de la grande : `<chemin complet>.v720.<ext>`.
// Le nom de la grande est gardé ENTIER (extension comprise) : c'est ce qui
// permet de la retrouver (`imageGrande`, `cheminsImageStorage`, app-02).
function _cheminImageLegere(filePath, format) {
  var marqueur = (typeof IMAGE_LEGERE_MARQUEUR === "string") ? IMAGE_LEGERE_MARQUEUR : ".v720";
  var ext = format === "webp" ? ".webp" : (format === "png" ? ".png" : ".jpg");
  return filePath + marqueur + ext;
}
function _octetsDataUrl(dataUrl) {
  var i = String(dataUrl || "").indexOf(";base64,");
  if (i === -1) return 0;
  var b64 = dataUrl.slice(i + 8), fin = (b64.match(/=+$/) || [""])[0].length;
  return Math.max(0, Math.floor(b64.length * 3 / 4) - fin);
}
function _blobDepuisDataUrl(dataUrl) {
  var i = dataUrl.indexOf(";base64,");
  if (i === -1) return null;
  var bstr = atob(dataUrl.slice(i + 8)), u8 = new Uint8Array(bstr.length);
  for (var k = 0; k < bstr.length; k++) u8[k] = bstr.charCodeAt(k);
  return new Blob([u8], { type: (dataUrl.match(/^data:([^;,]+)/) || [])[1] || "application/octet-stream" });
}

// Fonction d'upload média vers Supabase Storage (avec fallback)
// `opts.legere` : produire la version légère à côté de la grande, et rendre
// SON URL. Demandée par les photos de publication (2026-09-21) et, depuis le
// 2026-11-09, par les avatars, couvertures, photos et fonds de passion,
// couvertures d'activité et de bobine. ⚠️ CE N'EST PAS QU'UNE AFFAIRE D'OCTETS :
// sans légère, `passioThumb` demande une TRANSFORMATION d'image à Supabase, et le
// forfait Pro n'en compte que 100 images d'origine par mois (relevé 19/100 avec
// dix comptes le 20/09) — un mur vers 50 profils avec photo, spend cap actif.
// Une story (plein écran, object-fit: cover) ne la demande pas.
// `opts.cache` : durée de cache (s) quand le chemin est RÉÉCRIT à l'identique
// (`upsert` d'une photo de passion, d'une couverture d'activité modifiée) — le
// navigateur garderait sinon l'ancienne image un an. Supabase purge son CDN
// lui-même à la réécriture ; le navigateur, lui, ne le sait pas.
const DOSSIERS_IMAGE_LEGERE = ["photos", "avatars", "covers", "passion_photos", "passion_covers", "events"];
// PRIVATE MEDIA UPLOAD v1 : reservation avant flux, parent lie par son vrai INSERT.
passioMediaProteges.envoyer = (function(){
  var plans=new WeakMap(),MAX=27262976;
  var extensions={"image/jpeg":"jpg","image/png":"png","image/webp":"webp","image/gif":"gif","video/mp4":"mp4","video/webm":"webm","audio/mp4":"m4a","audio/webm":"webm","audio/ogg":"ogg","audio/mpeg":"mp3"};
  function erreur(){return new Error("media_protege_envoi_refuse");}
  async function requete(chemin,init){
    return passioMediaProteges.avecSession(async function(c){
      var headers=Object.assign({apikey:SUPABASE_KEY},c.headers,init.headers||{});
      return fetch(new URL(chemin,SUPABASE_URL).href,Object.assign({},init,{headers:headers,signal:c.signal,cache:"no-store",credentials:"omit",redirect:"error"}));
    });
  }
  async function envoyer(genre,obj){
    if(!obj||!window._supaReal||!supa||!/^(posts|stories)$/.test(genre))throw erreur();
    var capture=passioMediaProteges.capture();
    if(!capture.uid||(obj.authorId&&obj.authorId!=="me"&&obj.authorId!==capture.uid))throw erreur();
    if(!obj.id)obj.id=(genre==="stories"?"story_":"post_")+uid();
    if(!/^[A-Za-z0-9_-]{1,120}$/.test(obj.id))throw erreur();
    // Une republication n'enregistre aucun nouvel asset : son lien SQL prouve sa source.
    if(genre==="posts"&&obj.sharedReel)return null;
    var valeur=genre==="stories"?obj.media:obj.type==="video"?obj.video:obj.type==="audio"?obj.audio:obj.image;
    if(!valeur&&obj._pmpOwner===capture.uid)valeur=obj._pmpReference;
    if(!valeur&&((genre==="posts"&&/^(video|audio)$/.test(obj.type))||(genre==="stories"&&/^(photo|video)$/.test(obj.mediaType))))throw erreur();
    if(!valeur)return null;
    var existant=plans.get(obj);
    if(existant&&passioMediaProteges.courant(existant.capture)&&existant.promise)return existant.promise;
    var sauvegarde=obj._pmpReference&&obj._pmpOwner===capture.uid?obj._pmpReference:valeur;
    var connue=passioMediaProteges.parser(sauvegarde);
    if(connue){if(connue.type!==genre||connue.id!==obj.id)throw erreur();return {reference:sauvegarde,poster:obj._pmpPoster||null};}
    if(typeof valeur!=="string"||valeur.indexOf("data:")!==0)throw erreur(); // Aucun repli public ou copie distante implicite.
    var plan=existant&&passioMediaProteges.courant(existant.capture)?existant:{capture:capture,cle:crypto.randomUUID(),variantes:null,uploads:new Set(),id:obj.id,genre:genre};
    if(plan.id!==obj.id||plan.genre!==genre)throw erreur();plans.set(obj,plan);
    plan.promise=(async function(){
      await passioMediaProteges.capacites();
      if(!passioMediaProteges.courant(capture))throw erreur();
      var variantes=plan.variantes||[];
      function ajouter(nom,data){
        var blob=_blobDepuisDataUrl(data),mime=blob.type.toLowerCase();
        if(!extensions[mime]||!blob.size||blob.size>MAX||(nom!=="original"&&mime.indexOf("image/")!==0))throw erreur();
        variantes.push({variant:nom,mime_type:mime,byte_size:blob.size,blob:blob});
      }
      if(!plan.variantes){
        var image=valeur.indexOf("data:image/")===0&&valeur.indexOf("data:image/gif")!==0;
        if(image)valeur=await _downscaleImageForUpload(valeur);
        ajouter("original",valeur);
        if(image&&genre==="posts"){
          var legere=await _imageLegerePourFil(valeur);if(legere&&legere.dataUrl)ajouter("v720",legere.dataUrl);
        }
        if(genre==="posts"&&obj.type==="video"&&(obj.poster||obj.image)){
          var poster=obj.poster||obj.image;
          if(typeof poster!=="string"||poster.indexOf("data:image/")!==0)throw erreur();
          ajouter("poster",await _downscaleImageForUpload(poster));
        }
        plan.variantes=variantes;
      }
      if(!passioMediaProteges.courant(capture))throw erreur();
      var cle=plan.cle;
      var reservation=await requete('/rest/v1/rpc/media_reserver',{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({p_type:genre,p_source_id:obj.id,p_cle_idempotence:cle,
        p_variantes:variantes.map(function(v){return {variant:v.variant,mime_type:v.mime_type,byte_size:v.byte_size};})})});
      if(!reservation.ok)throw erreur();var r=await reservation.json();
      if(!r||r.asset_id!==cle||r.bucket_id!=="content-protected"||!Array.isArray(r.objects)||r.objects.length!==variantes.length)throw erreur();
      for(var i=0;i<variantes.length;i++){
        if(!passioMediaProteges.courant(capture))throw erreur();
        var v=variantes[i],objet=r.objects.find(function(o){return o&&o.variant===v.variant;});
        var chemin=capture.uid+"/"+cle+"/"+v.variant+"."+extensions[v.mime_type];
        var reference="https://media.passio.invalid/private-media/"+genre+"/"+obj.id+"/"+cle+"/"+v.variant;
        if(!objet||objet.object_key!==chemin||objet.reference!==reference||objet.mime_type!==v.mime_type||objet.byte_size!==v.byte_size)throw erreur();
        if(!plan.uploads.has(v.variant)){
          var upload=await requete('/storage/v1/object/content-protected/'+chemin.split('/').map(encodeURIComponent).join('/'),{method:"POST",headers:{"Content-Type":v.mime_type,"cache-control":"max-age=0","x-upsert":"false"},body:v.blob});
        // Un conflit sur NOTRE chemin immuable peut etre un retry d'un flux deja termine.
        // La liaison DB relit ensuite owner/MIME/taille reels : le conflit seul n'est jamais un succes de publication.
          await upload.body?.cancel();if(!upload.ok&&upload.status!==409)throw erreur();plan.uploads.add(v.variant);
        }
        v.reference=reference;
      }
      if(!passioMediaProteges.courant(capture))throw erreur();
      var original=variantes.find(function(v){return v.variant==="original";}),vignette=variantes.find(function(v){return v.variant==="v720";}),couverture=variantes.find(function(v){return v.variant==="poster";});
      var resultat={reference:(vignette||original).reference,poster:couverture?couverture.reference:null};
      obj._pmpOwner=capture.uid;obj._pmpReference=resultat.reference;obj._pmpPoster=resultat.poster;return resultat;
    })();
    try{return await plan.promise;}catch(error){plan.promise=null;throw error;}
  };
  envoyer.terminer=function(obj){plans.delete(obj);};
  passioMediaProteges.surInvalidation(function(){plans=new WeakMap();});
  return envoyer;
})();
passioMediaProteges.verifierParent=async function(genre,attendu,resultat){
  var capture=passioMediaProteges.capture();
  if(!/^(posts|stories)$/.test(genre)||!attendu||attendu.author_id!==capture.uid||!/^[A-Za-z0-9_-]{1,120}$/.test(attendu.id||""))return false;
  var donnees=resultat&&resultat.data;
  if(resultat&&resultat.error){
    if(resultat.error.code!=="23505")return false;
    var relu=await passioMediaProteges.avecSession(async function(c){return supa.from(genre).select("id,author_id,media_url").eq("id",attendu.id).maybeSingle().abortSignal(c.signal);});
    if(relu.error)return false;donnees=relu.data;
  }
  var row=Array.isArray(donnees)?donnees.length===1&&donnees[0]:donnees;
  return passioMediaProteges.courant(capture)&&!!row&&row.id===attendu.id&&row.author_id===capture.uid&&row.media_url===attendu.media_url;
};
passioMediaProteges.appliquerEnvoi=function(obj,resultat){
  if(resultat){
    if(Object.prototype.hasOwnProperty.call(obj,"media"))obj.media=resultat.reference;
    else if(obj.type==="video")obj.video=resultat.reference;else if(obj.type==="audio")obj.audio=resultat.reference;else obj.image=resultat.reference;
    if(resultat.poster){obj.poster=resultat.poster;obj.image=resultat.poster;}
  }
  passioMediaProteges.envoyer.terminer(obj);
};
// Presentation seulement : ces metadonnees ne prouvent aucun droit ni MIME.
passioMediaProteges.presentation=function(row){
  var ref=passioMediaProteges.parser(row&&row.media_url);if(!ref||ref.type!=="posts"||ref.id!==row.id)return null;
  var raw=row.shared_data;try{if(typeof raw==="string")raw=JSON.parse(raw);}catch(_){return null;}
  var info=raw&&raw.passio_media;
  if(!info||info.protocol!==1||["photo","video","audio"].indexOf(info.type)===-1)return null;
  var poster=passioMediaProteges.parser(info.poster),couverture=null;
  if(poster&&poster.type===ref.type&&poster.id===ref.id&&poster.asset===ref.asset&&poster.variant==="poster")couverture=info.poster;
  return {type:info.type,image:info.type==="photo"?row.media_url:couverture,video:info.type==="video"?row.media_url:null,audio:info.type==="audio"?row.media_url:null,poster:couverture};
};
// END PRIVATE MEDIA UPLOAD v1
async function supaUploadMedia(postId, folder, base64Data, mediaType, opts) {
  if(["photos","videos","audios"].indexOf(folder)!==-1)return null; // Publications/stories : reservation protegee obligatoire.
  console.log(`📤 [UPLOAD] Début upload ${folder}/${postId}`);

  if (!base64Data || !base64Data.startsWith("data:")) {
    console.warn("⚠️ [UPLOAD] Format base64 invalide - utiliser fallback");
    return base64Data;  // Retourner le base64 comme fallback
  }

  try {
    // ⚠️ Tester `supa.storage` ne prouve plus rien : le stub hors ligne l'expose
    // (il doit le faire, sinon toute pièce jointe lève). Sans `_supaReal`, on
    // paierait le downscale canvas + l'atob de la base64 entière (~25 Mo pour
    // une vidéo), trois fois de suite via supaPublishPostWithRetry, pour finir
    // sur l'échec d'upload de la ligne ~2800. Même verdict, gel d'UI en moins.
    if (!supa || !window._supaReal) return base64Data;

    // Images (hors GIF) : downscale avant conversion en Blob.
    var _estImage = mediaType !== "video" && mediaType !== "audio" && base64Data.indexOf("data:image/") === 0 && base64Data.indexOf("data:image/gif") !== 0;
    if (_estImage) {
      try { base64Data = await _downscaleImageForUpload(base64Data); } catch (e) {}
    }
    // Une version légère à côté de la grande, quand l'APPELANT la demande : le
    // dossier ne suffit pas à le dire (les stories photo vont aussi dans
    // `photos`, et gardent leur image plein écran). La liste des dossiers reste
    // une seconde garde : une légère ne naît jamais hors d'un dossier d'images.
    var _legere = null, _legereDemandee = !!(opts && opts.legere) && _estImage && DOSSIERS_IMAGE_LEGERE.indexOf(folder) !== -1;
    var _cache = (opts && /^\d{1,8}$/.test(String(opts.cache || ""))) ? String(opts.cache) : "31536000";
    if (_legereDemandee) {
      var _largeurLegere = DOSSIERS_AVATAR.indexOf(folder) !== -1 ? IMAGE_LEGERE_LARGEUR_AVATAR : undefined;
      try { _legere = await _imageLegerePourFil(base64Data, _largeurLegere); } catch (e) { _legere = null; }
    }

    // Convertir base64 en Blob — découpe sur « ;base64, » (PAS la première
    // virgule : un mime « …codecs=avc1,mp4a… » contient une virgule → l'ancien
    // split(",") produisait un base64 invalide, atob levait, et le catch final
    // renvoyait le base64 en douce → media_url NULL en DB).
    const b64i = base64Data.indexOf(";base64,");
    if (b64i === -1) return base64Data;
    const bstr = atob(base64Data.slice(b64i + 8));
    const u8arr = new Uint8Array(bstr.length);
    for (let i = 0; i < bstr.length; i++) u8arr[i] = bstr.charCodeAt(i);
    const blob = new Blob([u8arr], { type: (base64Data.match(/^data:([^;,]+)/) || [])[1] || "application/octet-stream" });

    let ext = ".jpg";
    // Extension fidèle au conteneur réel : un webm renommé .mp4 trompe les
    // heuristiques de lecture (iOS surtout, qui se fie aussi à l'URL).
    if (mediaType === "video") ext = (base64Data.indexOf("data:video/webm") === 0) ? ".webm" : ".mp4";
    // ⚠️ Même exigence que pour la vidéo, juste au-dessus — elle n'avait pas été
    // appliquée ici. `.mp3` était écrit EN DUR alors que MediaRecorder n'en
    // produit JAMAIS : le Studio enregistre en `audio/webm` (Android) ou
    // `audio/mp4` (iPhone). Le fichier arrivait donc dans Storage avec une
    // extension qui mentait sur son contenu, et iOS — qui se fie aussi à l'URL —
    // refusait de le lire. On dérive l'extension du conteneur RÉEL.
    else if (mediaType === "audio") {
      ext = (base64Data.indexOf("data:audio/webm") === 0) ? ".webm"
          : (base64Data.indexOf("data:audio/ogg") === 0) ? ".ogg"
          : ".m4a";                                  // audio/mp4 → .m4a
    }
    else if (base64Data.indexOf("data:image/webp") === 0) ext = ".webp";
    else if (base64Data.indexOf("data:image/png") === 0) ext = ".png";
    else if (base64Data.indexOf("data:image/gif") === 0) ext = ".gif";
    // ⚠️ Tout autre type d'image tombait sur « .jpg » par défaut : un HEIC d'iPhone
    // se retrouvait servi en .jpg, que la plupart des navigateurs refusent de
    // décoder — média en ligne mais invisible, sans le moindre signal. On rend
    // l'extension fidèle au type réel plutôt que de mentir sur le contenu.
    else {
      var _mime = (base64Data.match(/^data:image\/([a-z0-9.+-]+)/i) || [])[1];
      if (_mime && !/^(jpeg|jpg)$/i.test(_mime)) ext = "." + _mime.toLowerCase();
    }
    const filePath = `${folder}/${MY_UID}/${postId}${ext}`;

    const { error } = await supa.storage.from("content").upload(filePath, blob, {
      cacheControl: _cache,
      upsert: true,
    });

    if (error) return base64Data;

    // ⚠️ ORPHELIN. À partir d'ici le fichier EST dans Storage. Si l'on repart avec
    // le base64, l'appelant considérera l'upload échoué et n'écrira jamais l'URL :
    // le fichier restera en ligne, référencé par personne, facturé pour toujours.
    // On le retire donc avant de rendre la main.
    var _obtenue = null;
    try {
      const { data: publicUrl } = supa.storage.from("content").getPublicUrl(filePath);
      if (publicUrl?.publicUrl) _obtenue = cdnUrl(publicUrl.publicUrl);
    } catch (e) {}
    // La légère APRÈS la grande : si elle échoue, la grande vit seule, sans
    // marqueur, et tout se passe comme avant. Jamais l'inverse (une légère sans
    // grande serait une photo sans original).
    if (_obtenue && _legere) {
      var _issue = "legere";
      try {
        var _cheminLeger = _cheminImageLegere(filePath, _legere.format);
        var _resLeger = await supa.storage.from("content").upload(_cheminLeger, _blobDepuisDataUrl(_legere.dataUrl), { cacheControl: _cache, upsert: true });
        if (!_resLeger.error) {
          const { data: _urlLegere } = supa.storage.from("content").getPublicUrl(_cheminLeger);
          if (_urlLegere?.publicUrl) _obtenue = cdnUrl(_urlLegere.publicUrl); else _issue = "url_legere_absente";
        } else _issue = "envoi_legere_refuse";
      } catch (e) { _issue = "envoi_legere_erreur"; }
      // Une mesure par photo : les octets réellement produits, jamais l'URL.
      try { if (window.tel && tel.action) tel.action("image_legere", {
        grande_octets: _octetsDataUrl(base64Data), legere_octets: _octetsDataUrl(_legere.dataUrl),
        largeur: _legere.largeur, format: _legere.format, issue: _issue
      }); } catch (e) {}
    } else if (_legereDemandee && _obtenue) {
      try { if (window.tel && tel.action) tel.action("image_legere", { grande_octets: _octetsDataUrl(base64Data), legere_octets: 0, largeur: 0, format: "aucune", issue: "sans_legere" }); } catch (e) {}
    }
    if (_obtenue) return _obtenue;
    try { await supa.storage.from("content").remove([filePath]); } catch (e) {}
    console.warn("upload : URL publique introuvable, fichier retiré de Storage —", filePath);
    return base64Data;

  } catch (e) {
    return base64Data;
  }
}

// Version legacy (fallback)
async function supaPublishPost(post) {
  try { await supaPublishPostWithRetry(post); } catch(e) {}
}

// `authorId` (2026-07-20) : restreint le chargement aux posts d'UN auteur —
// utilisé par la vue « profil visité », qui doit montrer TOUT son contenu (y
// compris des posts trop anciens pour la page courante du fil). Dans ce mode on
// ne touche PAS `_feedServerMayHaveMore` (c'est l'état de pagination DU FIL).
const FEED_SERVER_PAGE_SIZE = 20;
let _feedPagination = null;
// ⚠️ DEUX LECTURES DE LA TÊTE DU FIL PEUVENT SE CROISER, ET LA PLUS ANCIENNE
// GAGNAIT (D-06, audit du 2026-11-02). Cinq appelants relisent la PREMIÈRE page
// sans génération — tirer-pour-rafraîchir (app-02), retour en ligne (app-09),
// contenu public de la première visite, rechargement après publication,
// démarrage — et chacun fait `state.supabasePosts = posts` à la réponse. Deux
// gestes rapprochés sur un réseau instable : la réponse partie en premier
// arrive en dernier et REMPLACE le fil par une page PLUS VIEILLE. Mesuré au
// banc (faux serveur qui répond à la 1re requête après la 2e) : le fil gardait
// « ANCIENNE page », la « NOUVELLE » était perdue jusqu'au filet suivant.
// Le filet de 60 s (`generation`) se protège déjà ; ici c'est la règle pour
// TOUS les appelants, au seul point d'étranglement : chaque lecture de tête
// prend un numéro, et une lecture DÉPASSÉE par une plus récente rend `[]` —
// la valeur que tous les appelants traitent déjà comme « rien à remplacer ».
// Les pages suivantes (`offset`/`cursor`) et les profils (`authorId`) ne sont
// pas concernés : ils ne remplacent pas la tête.
let _feedTeteSeq = 0;
let _feedTeteDerniereServie = 0;
let _feedCartesBrutes = null;
let _feedCartesRpcAbsentJusqua = 0;
const _feedRevisionsAffichees = new WeakMap();

// Construire la même lecture pour la réouverture et le parcours normal.
// Aucun effet sur le fil, les médias, les profils ou le curseur à ce stade.
function requetePostsDirecte(offset, authorId, options, pageSize) {
  // ⚠️ `event_id` fait partie du SELECT depuis le 2026-08-28. Il était ÉCRIT
  // par `supaPublishPostWithRetry` mais jamais RELU : une publication reliée
  // à une activité perdait son lien au premier rechargement, et le
  // « Voir l'activité » du fil (lot UI-3B) ne fonctionnait donc que sur le
  // contenu de démonstration. Défaut silencieux : rien n'échouait, la porte
  // vers l'IRL disparaissait simplement.
  // `edited_at` (CRE-C16 / FIL-C24, migration du 2026-11-13) : la mention
  // « modifié ». Même repli qu'`event_id` sur une base pas encore migrée.
  const compacte = typeof PassioCartesFil !== "undefined" && PassioCartesFil.lectureCompacteActive?.(SUPABASE_URL) === true;
  // Une PWA peut encore servir l'ancien module de cartes pendant la mise à jour.
  var COLONNES = "id, author_id, passion_id, mood, content, media_url, created_at, edited_at, is_reel, overlays, vlog, shared_from_post_id, shared_data, event_id, profiles!author_id(username,emoji,color,avatar_url,is_private)";
  if (compacte) COLONNES = PassioCartesFil.colonnesDirectes;
  async function _interroger(cols, idsCites) {
    let q = supa.from("posts").select(cols);
    if (compacte && typeof q.setHeader === "function") q = q.setHeader("Accept", PassioCartesFil.acceptDirect);
    if (idsCites) {
      const resultat = await q.in("id", idsCites).limit(idsCites.length);
      if (compacte && Array.isArray(resultat.data)) resultat.data = resultat.data.map(PassioCartesFil.normaliserLigneDirecte);
      return resultat;
    }
    if (authorId) q = q.eq("author_id", authorId);
    if (options.pagePassions) q = q.in("passion_id", options.pagePassions.ids);
    // Pages pro (2026-12-17) : les publications d'UNE page, par identifiants
    // (`publications_pages`, js/pages-pro.js). Ni curseur ni cache du fil.
    if (options.pageIds) q = q.in("id", options.pageIds);
    if (options.postId) q = q.eq("id", options.postId);
    // Le curseur porte la dernière ligne BRUTE, même si le filtre local la
    // cache. Une insertion/suppression récente ne décale plus la page suivante.
    if (!authorId && options.cursor) {
      const date = JSON.stringify(options.cursor.created_at);
      const id = JSON.stringify(options.cursor.id);
      q = q.or("created_at.lt." + date + ",and(created_at.eq." + date + ",id.lt." + id + ")");
    }
    const debut = options.cursor && !authorId ? 0 : offset;
    const resultat = await q.order("created_at", { ascending: false }).order("id", { ascending: false }).range(debut, debut + pageSize - 1);
    if (compacte && Array.isArray(resultat.data)) resultat.data = resultat.data.map(PassioCartesFil.normaliserLigneDirecte);
    return resultat;
  }
  return { COLONNES, interroger: _interroger };
}

// Uniquement la première page d'un compte de retour. Le résultat brut reste
// local à cette ouverture. Le filtrage dépend de l'état restauré et ne peut
// donc pas commencer ici, même si le serveur répond immédiatement.
function anticiperPremierePage() {
  if (_feedTeteSeq !== 0 || window.PASSIO_SUPABASE_CIBLE?.testerCartesFil === true) return null;
  const { COLONNES, interroger } = requetePostsDirecte(0, null, {}, FEED_SERVER_PAGE_SIZE);
  return {
    colonnes: COLONNES, generation: _profileCacheGeneration, boucle: _feedRefreshGeneration,
    extras: window._feedExtraPosts,
    lecture: interroger(COLONNES).then(reponse => ({ reponse, recu: Date.now() })).catch(() => null),
  };
}

async function supaLoadPosts(offset = 0, authorId = null, options = {}) {
  // Hors du `try` : le `catch` final rend lui aussi le verdict réseau de la tête.
  let teteSeq = 0;
  try {
    const owner = typeof MY_UID !== "undefined" ? MY_UID : null;
    const cacheGeneration = typeof _profileCacheGeneration !== "undefined" ? _profileCacheGeneration : 0;
    const paginationAvant = _feedPagination;
    teteSeq = (!authorId && !options.pagePassions && !options.pageIds && offset === 0 && !options.cursor) ? ++_feedTeteSeq : 0;
    const lectureValide = () => owner === (typeof MY_UID !== "undefined" ? MY_UID : null)
      && cacheGeneration === (typeof _profileCacheGeneration !== "undefined" ? _profileCacheGeneration : 0)
      && (options.generation === undefined || options.generation === _feedRefreshGeneration)
      && (!teteSeq || teteSeq > _feedTeteDerniereServie);
    // Une lecture de tête qui va rendre son verdict (données ou page vide) est
    // désormais la plus récente SERVIE : celles parties avant elle sont périmées.
    // Le serveur a répondu : le réseau n'est pas en panne (séparateur du fil, app-02).
    const servir = () => {
      if (teteSeq && teteSeq > _feedTeteDerniereServie) {
        _feedTeteDerniereServie = teteSeq;
        noterLectureTeteFil(false);
        if (options.teteServie) options.teteServie(teteSeq);
      }
    };
    const pageSize = authorId ? 60 : FEED_SERVER_PAGE_SIZE;
    const extraAvant = !authorId && !options.pagePassions && !options.pageIds && offset === 0 ? new Set((window._feedExtraPosts || []).map(p => p.id)) : null;
    let { COLONNES, interroger: _interroger } = requetePostsDirecte(offset, authorId, options, pageSize);
    // La variante a réduit les octets, mais a dépassé le seuil de latence du banc.
    const versionner = teteSeq && owner && SUPABASE_URL === "https://fcksxofaelcdmmifnwjo.supabase.co"
      && window.PASSIO_SUPABASE_CIBLE?.testerCartesFil === true
      && Date.now() >= _feedCartesRpcAbsentJusqua && typeof PassioCartesFil !== "undefined";
    const precedentBrut = _feedCartesBrutes;
    function carteAdmissible(r) {
      return !r.profiles?.is_private && !(typeof postSupprime === "function" && postSupprime(r.id))
        && !projectionHeritageLecture().candidat(r.media_url);
    }
    // L'anticipation ne vaut que pour la première lecture, avec le même
    // client, le même compte restauré et le même format de réponse. Une
    // autre lecture entre-temps doit garder son ordre normal de priorité.
    const ouverture = options.ouverture;
    const avance = ouverture?.page;
    let resultat;
    if (avance && !versionner && teteSeq === 1 && ouverture.etatLu &&
        avance.colonnes === COLONNES && avance.generation === cacheGeneration &&
        avance.extras === window._feedExtraPosts &&
        avance.boucle === _feedRefreshGeneration && ouverture.reutilisable()) {
      const recue = await avance.lecture;
      if (!lectureValide() || !ouverture.courante()) return [];
      // Une suspension pendant la restauration peut dépasser toute la durée
      // du lancement. Dans ce cas, relire la page comme à l'ordinaire.
      const age = recue ? Date.now() - recue.recu : -1;
      if (age >= 0 && age < 6000 && Array.isArray(recue.reponse?.data) && !recue.reponse.error &&
          ouverture.reutilisable() && avance.boucle === _feedRefreshGeneration) resultat = recue.reponse;
    }
    if (!resultat) resultat = versionner ? await PassioCartesFil.lire(connues => supa.rpc("fil_cartes_page", { _versions: connues }),
      precedentBrut && precedentBrut.owner === owner && precedentBrut.generation === cacheGeneration
        ? precedentBrut.page : null, carteAdmissible) : await _interroger(COLONNES);
    if (versionner && ["PGRST202", "42883", "42501", "PAGE_FIL_INVALIDE"].includes(resultat.error?.code)) {
      if (["PGRST202", "42883"].includes(resultat.error.code)) _feedCartesRpcAbsentJusqua = Date.now() + 3600000;
      resultat = await _interroger(COLONNES);
    }
    let { data, error, status } = resultat;
    if (error && /edited_at/.test(error.message || "")) {
      COLONNES = COLONNES.replace(" edited_at,", "");
      ({ data, error, status } = await _interroger(COLONNES));
    }
    // Repli symétrique de celui de l'écriture : sur une base où la migration
    // IRL v2 n'est pas appliquée, un SELECT nommant `event_id` échoue en bloc
    // et VIDERAIT le fil. On réessaie sans la colonne plutôt que de tout perdre.
    if (error && /event_id/.test(error.message || "")) {
      COLONNES = COLONNES.replace(", event_id,", ",");
      ({ data, error, status } = await _interroger(COLONNES));
    }
    if (error) {
      diagLog("feed_lecture: " + error.message);
      // ⚠️ UNE PANNE N'EST PAS UNE PAGE VIDE (2026-11-09) : les deux rendent `[]`,
      // seul ce verdict dit au séparateur du fil laquelle des deux annoncer.
      // Un REFUS (401/403, 42501, PGRST*) prouve que le serveur a répondu : la
      // communauté s'affiche telle que la RLS la donne. Une passerelle en 5xx ou
      // un débit dépassé (429), non — rien n'a été lu (relecture du 09/11 : un
      // 503 après « Réessayer » réannonçait une communauté vide). `status` est
      // hors de l'objet `error` chez supabase-js. Ce verdict ne sert QU'À
      // l'affichage : `estEchecReseau` reste seul juge du rejeu.
      if (teteSeq && teteSeq > _feedTeteDerniereServie) {
        noterLectureTeteFil(estEchecReseau(error) || status >= 500 || status === 429);
      }
      if (options.propagerErreur) throw error;
      return [];
    }
    if (!lectureValide()) return [];
    data=await passioMediaProteges.projeterHeritageLignes(data||[]);
    if(!lectureValide())return [];
    const lignesBrutes = data || [];
    // Ne publier ni curseur ni cache avant le dernier await d'hydratation.
    function memoriserPage() {
      if (authorId || options.pageIds || !lectureValide()) return;
      if (teteSeq) {
        const page = resultat.cache;
        if (page) {
          const visibles = new Set(data.map(r => r.id));
          for (const id of page.lignes.keys()) if (!visibles.has(id)) page.lignes.delete(id);
        }
        _feedCartesBrutes = page && page.lignes.size ? { owner, generation: cacheGeneration, page } : null;
      }
      const derniere = lignesBrutes[lignesBrutes.length - 1];
      const cursor = derniere && derniere.created_at ? { created_at: derniere.created_at, id: derniere.id } : null;
      if (options.pagePassions) {
        // La recherche du visiteur a sa propre frontière, y compris si toutes
        // les lignes brutes ont été exclues à l’hydratation.
        options.pagePassions.suite = lignesBrutes.length === pageSize ? cursor : null;
        return;
      }
      const suite = {
        owner, offset: offset + lignesBrutes.length,
        cursor,
        more: lignesBrutes.length === pageSize,
        advanced: offset > 0 || !!options.cursor,
        head: offset === 0 ? lignesBrutes.map(p => p.id).join("|") : (paginationAvant && paginationAvant.head),
      };
      // Une page lancée sous l'ancienne tête peut encore fournir des posts,
      // mais ne doit pas franchir la frontière installée par un refresh récent.
      if (suite.advanced && _feedPagination !== paginationAvant) return;
      // Tête inchangée : conserver la position et la fin de liste connues.
      // Tête modifiée : repartir de sa frontière, sinon une rafale de nouveaux
      // posts pourrait laisser un trou entre elle et les pages plus anciennes.
      if (!_feedPagination || _feedPagination.owner !== owner || suite.advanced || !_feedPagination.advanced
          || suite.head !== _feedPagination.head) {
        _feedPagination = suite;
        window._feedServerMayHaveMore = suite.more;
      }
      if (extraAvant) {
        const ids = new Set(lignesBrutes.map(p => p.id));
        const frontiere = derniere && supaTs(derniere.created_at);
        window._feedExtraPosts = (window._feedExtraPosts || []).filter(function (p) {
          if (!extraAvant.has(p.id)) return true; // arrivé en direct pendant la lecture
          if (ids.has(p.id)) return false;        // relu, éventuellement masqué par les filtres
          if (lignesBrutes.length < pageSize) return false; // instantané serveur complet
          // Les anciennes pages restent disponibles ; une suppression dans
          // la tranche relue, elle, n'est jamais réinjectée par le cache.
          return !p.createdAt || !frontiere || p.createdAt < frontiere
            || (p.createdAt === frontiere && p.id < derniere.id);
        });
      }
    }
    // 🔒 Comptes privés : leurs posts ne sont montrés qu'à leurs abonnés (et à
    // eux-mêmes). Filtré côté client (le feed/bobines/profil visité passent tous
    // par ici) — filet visuel de beta, pas une barrière RLS.
    const _following = (state.user && state.user.following) || [];
    const auteurVisible = r =>
      !r.profiles?.is_private || r.author_id === MY_UID || _following.includes(r.author_id);
    data = (data || []).filter(auteurVisible);
    // 🪦 Publications supprimées : elles ne doivent JAMAIS revenir par une page
    // serveur. C'est le point d'étranglement de TOUTES les lectures de posts
    // (fil, rafraîchissement 60 s, pull-to-refresh, retour d'arrière-plan,
    // rechargement d'après publication, profil, bobines) — filtrer ici couvre
    // les consommateurs d'un coup, y compris ceux qui n'existent pas encore.
    // Le cas normal est une liste vide : coût nul.
    if (typeof postSupprime === "function") {
      data = data.filter(function (r) { return !postSupprime(r.id); });
    }
    if (!data || !data.length) { memoriserPage(); servir(); return []; }
    // Compteurs, mon like, aperçus et réactions : UNE lecture groupée pour la
    // page (`fil_compteurs`), et les quatre lectures d'avant en repli tant que
    // la fonction n'est pas en base.
    const postIds = data.map(r => r.id);
    const idsPage = new Set(postIds);
    const idsCites = [...new Set(data.map(r => r.shared_from_post_id).filter(id => id && !idsPage.has(id)))];
    // Une lecture groupée retrouve aussi la source d'une ancienne republication.
    // Ces lignes ne changent ni la page du fil, ni son curseur, ni ses compteurs.
    let sources = [];
    let sourcesLues = false;
    if (idsCites.length) {
      const refusAcces = (erreur, statut) => [401, 403].includes(Number(statut || erreur?.status))
        || erreur?.code === "42501";
      try {
        const reponse = await _interroger(COLONNES, idsCites);
        if (!reponse.error && Array.isArray(reponse.data)) {
          const lignes = reponse.data.filter(r => idsCites.includes(r.id) && auteurVisible(r)
            && !postSupprime(r.id) && !(state.user.blocked || []).includes(r.author_id));
          sources = await passioMediaProteges.projeterHeritageLignes(lignes);
          sourcesLues = true;
        } else if (refusAcces(reponse.error, reponse.status)) {
          sourcesLues = true;
        }
      } catch (e) {
        sourcesLues = refusAcces(e);
        diagLog("lecture des publications citées", e && e.message);
      }
      if (!lectureValide()) return [];
    }
    const likeReadTokens = new Map(postIds.map(id => [id, _postLikeReadToken(id)]));
    // RV-39 : les réactions d'autrui déjà sur MES copies avant la lecture — les
    // seules que sa réponse a le droit de retirer (`_recopierReactionsAutrui`, app-04).
    const reactionsAvant = (typeof _reactionsAutruiAvantLecture === "function") ? _reactionsAutruiAvantLecture(postIds) : null;
    const complements = await _chargerComplementsFil(postIds);
    if (!lectureValide()) return [];
    // Résout les auteurs des aperçus en une requête (sans embed) — le cache ne
    // redemande que les manquants.
    // ⚠️ ET LEURS RÉPONSES ET « J'AIME » (2026-11-13, retour de Benjamin, captures
    // à l'appui). `fil_compteurs` rend le TEXTE des deux aperçus, pas leurs
    // interactions : sur la carte du fil, un commentaire qui portait quatre
    // réponses et sept « j'aime » s'affichait nu, et la bulle disait « 1 » — il
    // fallait ouvrir la publication pour voir qu'on lui avait répondu. Une lecture
    // de plus par page, bornée aux DEUX aperçus que la carte montre (le repli
    // sans `fil_compteurs` en rend jusqu'à 200 : on ne lit pas les leurs).
    const idsApercus = [];
    complements.parPost.forEach(function (c) { (c.apercus || []).slice(0, FIL_APERCUS_PEINTS).forEach(function (a) { if (a && a.id) idsApercus.push(a.id); }); });
    const [commentProfs, interApercus] = await Promise.all([
      _resolveProfilesByIds(complements.auteursApercus, lectureValide),
      idsApercus.length ? supaLoadCommentInteractions(idsApercus, lectureValide) : Promise.resolve(null),
    ]);
    if (!lectureValide()) return [];
    memoriserPage();
    servir();
    const cartes = data.concat(sources).map((r, idx) => {
      // Compléments en échec (D14-01) : la copie précédente fait foi, rien n'est
      // remis à zéro ; une publication jamais vue retombe sur le vide.
      const cpl = complements.parPost.get(r.id)
        || (complements.source === "echec" ? _complementConserve(r.id) : null)
        || _complementFilVide();
      // Une discussion déjà ouverte tient plus que les deux aperçus : le filet
      // remplace l'objet à chaque tour, il ne doit pas la ramener à deux lignes
      // (ni perdre son curseur) sous un titre qui en annonce quarante.
      const precedent = _discussionChargee(r.id, cpl.apercus, commentProfs);
      // Les interactions d'un aperçu : celles que la lecture vient de rendre ;
      // sinon (lecture en échec, ou aucune ligne pour lui) celles que sa copie
      // précédente portait — même règle que `hydrateCommentInteractions`, qui ne
      // touche pas un commentaire sans ligne. Sans ce report, chaque tour du
      // filet (l'objet est refait à chaque lecture) effaçait une réponse ou un
      // « j'aime » encore en route.
      const avantPost = (!precedent && typeof findPostAnywhere === "function") ? findPostAnywhere(r.id) : null;
      const avantCommentaires = (avantPost && Array.isArray(avantPost.comments)) ? avantPost.comments : [];
      const postComments = precedent ? precedent.comments : cpl.commentairesAvant ? cpl.commentairesAvant : cpl.apercus.map(c => {
        const cp = commentProfs[c.author_id] || {};
        const inter = (interApercus && interApercus[c.id]) || avantCommentaires.find(function (x) { return x && x.id === c.id; }) || null;
        return {
        id: c.id, authorId: c.author_id,
        authorName: cp.username || "Profil",
        authorEmoji: cp.emoji || "✨",
        text: c.content || "", content: c.content || "",
        createdAt: supaTs(c.created_at),
        fromSupabase: true,
        ...(inter ? { likes: inter.likes || 0, likedBy: (inter.likedBy || []).slice(), replies: (inter.replies || []).slice() } : {}),
      };});

      // Diagnostic du premier post
      if (idx === 0 && !passioMediaProteges.parser(r.media_url)) {
        diagLog(`📌 Post #1 détails:`);
        diagLog(`  - author_id: "${r.author_id}"`);
        diagLog(`  - passion_id: "${r.passion_id}"`);
        diagLog(`  - created_at (raw): ${r.created_at}`);
        const ts = supaTs(r.created_at);
        diagLog(`  - createdAt (ms): ${ts}`);
        diagLog(`  - Heure locale: ${new Date(ts).toLocaleString('fr-FR')}`);
        diagLog(`  - profiles?.username: "${r.profiles?.username}"`);
        diagLog(`  - profiles?.emoji: "${r.profiles?.emoji}"`);
        diagLog(`  → Affichera: "${r.profiles?.username || "Passionné"}"`);
        diagLog(`🎯 Passion filtrée actuelle: ${_activeFeedPassions.size > 0 ? Array.from(_activeFeedPassions).join(",") : "AUCUNE"}`);

        // ✅ DIAGNOSTIC VIDÉO
        diagLog(`📹 DIAGNOSTIC MEDIA:`);
        diagLog(`  - media_url défini? ${r.media_url ? "✅" : "❌"}`);
        if (r.media_url) {
          diagLog(`  - media_url: ${r.media_url.substring(0, 80)}...`);
          diagLog(`  - Contient .mp4? ${r.media_url.includes(".mp4") ? "✅" : "❌"}`);
          diagLog(`  - Contient videos/? ${r.media_url.includes("videos/") ? "✅" : "❌"}`);
          diagLog(`  - Contient .jpg/.png? ${r.media_url.includes(".jpg") || r.media_url.includes(".png") ? "✅" : "❌"}`);
          diagLog(`  - Contient photos/? ${r.media_url.includes("photos/") ? "✅" : "❌"}`);
        }
      }

      // Cache le profil de l'auteur (photo comprise) → propagation partout.
      // La passion du POST n'est pas celle du PROFIL : cet embed ne la relit pas.
      try { if (r.profiles && r.author_id) cacheRemoteProfile({ id: r.author_id, username: r.profiles.username, emoji: r.profiles.emoji, color: r.profiles.color, avatar_url: r.profiles.avatar_url }); } catch(e) {}
      const _pmpRef=passioMediaProteges.parser(r.media_url),_pmpPresentation=_pmpRef?passioMediaProteges.presentation(r):null;
      const loadedPost = {
        id: r.id, authorId: r.author_id,
        authorName: r.profiles?.username || "Profil",  // ✅ Doit toujours avoir un username depuis Supabase!
        authorEmoji: r.profiles?.emoji || "✨",  // ✅ Utiliser l'emoji depuis profiles
        authorColor: r.profiles?.color || "#8b5cf6",  // ✅ Utiliser la couleur depuis profiles
        authorAvatar: r.profiles?.avatar_url || null,  // 📷 Photo de profil (URL Storage) si définie
        authorPrive: r.profiles?.is_private === true,  // FIL-C27 : cadenas « Réservé aux abonnés »
        // ⚠️ Jamais « autre » : cette valeur fantôme n'est dans aucun des 19
        // identifiants du référentiel. Elle ne changeait rien à l'affichage
        // (`passionById` retombe sur son défaut dans les deux cas) mais elle
        // repartait en ÉCRITURE dès qu'un post relu était repartagé.
        passion: r.passion_id || null, mood: r.mood || "all",
        // ✅ Détecter le type basé sur l'extension du fichier dans media_url
        type: (() => {
          // ⚠️ ON GARDE LE TYPAGE « vlog », alors même que la fonctionnalité est
          // retirée (§6) — et c'est une garantie de CONFIDENTIALITÉ, pas une
          // survivance. La visibilité d'un carnet (« public / abonnés / privé »)
          // vit dans ce blob jsonb, hors de portée de la RLS : la ligne `posts`
          // part à quiconque peut lire l'auteur. C'est ce type qui permet à
          // `allFeedPosts` de les écarter TOUS, sans exception. Retirer cette
          // ligne ferait retomber un carnet « Privé » sur son type de média et
          // l'afficherait, en clair, dans le fil de tout le monde.
          if (r.vlog) return "vlog";
          if(_pmpRef)return _pmpPresentation?_pmpPresentation.type:"text";
          if (!r.media_url) return "text";
          const url = r.media_url.toLowerCase();
          if (url.includes(".mp4") || url.includes("videos/")) return "video";
          if (url.includes(".mp3") || url.includes(".wav") || url.includes("audios/")) return "audio";
          if (url.includes(".jpg") || url.includes(".png") || url.includes("photos/")) return "photo";
          return r.post_type || "photo";  // Fallback
        })(),
        text: r.content || "",
        // ✅ Charger media_url dans la bonne variable selon le type détecté
        image: (() => {
          if(_pmpRef)return _pmpPresentation?_pmpPresentation.image:null;
          if (!r.media_url) return null;
          const url = r.media_url.toLowerCase();
          if (url.includes(".mp4") || url.includes("videos/")) return null;
          if (url.includes(".mp3") || url.includes(".wav") || url.includes("audios/")) return null;
          return r.media_url;
        })(),
        video: (() => {
          if(_pmpRef)return _pmpPresentation?_pmpPresentation.video:null;
          if (!r.media_url) return null;
          const url = r.media_url.toLowerCase();
          if (url.includes(".mp4") || url.includes("videos/")) return r.media_url;
          return null;
        })(),
        audio: (() => {
          if(_pmpRef)return _pmpPresentation?_pmpPresentation.audio:null;
          if (!r.media_url) return null;
          const url = r.media_url.toLowerCase();
          if (url.includes(".mp3") || url.includes(".wav") || url.includes("audios/")) return r.media_url;
          return null;
        })(),
        createdAt: supaTs(r.created_at),  // ✅ Ajouter Z pour indiquer que c'est UTC!
        editedAt: r.edited_at ? supaTs(r.edited_at) : null,  // « modifié » (CRE-C16 / FIL-C24)
        likes: cpl.likes,
        liked: cpl.aime,
        comments: postComments, fromSupabase: true,
        ...(precedent ? { _commentsSuite: precedent.suite, ...(precedent.pagine ? { _commentsPagine: true } : {}) }
          : (cpl.commentairesAvant && cpl.suite !== undefined) ? { _commentsSuite: cpl.suite, ...(cpl.pagine ? { _commentsPagine: true } : {}) } : {}),
        // Compte EXACT des commentaires de premier niveau (RLS du lecteur) ;
        // `comments` ne porte plus que les aperçus. `nbCommentairesPost` (app-02)
        // est la seule autorité d'affichage. Absent (repli), on compte la liste.
        ...(Number.isSafeInteger(cpl.commentaires) ? { commentsTotal: cpl.commentaires } : {}),
        // `ci` : l'identifiant de la ligne (R37). Le repli du fil le lit ;
        // `fil_compteurs` ne le rend pas, et la clé naturelle le retrouve si
        // cet appareil a déjà lu ou reçu la ligne (`_ciRetrouverId`, app-04).
        // Une réaction dont le retrait est arrivé PENDANT cette lecture ne revient
        // pas : sa pierre tombale par clé l'écarte (RV-39, `_ciReactionPostTombee`).
        reactions: cpl.reactionsAvant ? cpl.reactionsAvant : cpl.reactions.filter(x =>!(typeof _ciReactionPostTombee === "function" && _ciReactionPostTombee(r.id, x)))
          .map(x => ({ id: (x.kind === "emoji" ? "semoji_" : "sgif_") + x.created_at + "_" + x.user_id,
            ci: x.id || (typeof _ciRetrouverId === "function"
              ? _ciRetrouverId({ comment_id: r.id, user_id: x.user_id, kind: x.kind, payload: x.payload, created_at: x.created_at })
              : null),
            authorId: x.user_id, text: x.payload,
            type: x.kind === "emoji" ? "emoji_reaction" : "gif_reaction", createdAt: supaTs(x.created_at) })),
        isReel: !!r.is_reel, // bobine (exclu du feed, affiché dans Bobines)
        // 🤝 Activité rattachée : c'est CE champ que `refEvenement()` (UI-3B)
        // lit pour poser « Voir l'activité ». Absent, la publication est
        // traitée comme non reliée — sans erreur, et sans porte vers l'IRL.
        ...(r.event_id ? { eventId: r.event_id } : {}),
        overlays: r.overlays || null,
        // ⚠️ La réhydratation des champs de carnet a été retirée (§6) : aucun
        // viewer ne les lit plus. La colonne `vlog` reste demandée dans le
        // SELECT — c'est elle qui permet, plus bas, de reconnaître un carnet
        // ancien pour l'écarter de l'affichage.
        // 🔄 Repost support: parse shared_from_post_id and shared_data if applicable
        ...(r.shared_from_post_id && { sharedReel: r.shared_from_post_id }),
        ...(_pmpPresentation&&{poster:_pmpPresentation.poster}),
        ...(r.shared_data && { sharedReelData: (() => {
          try {
            const partage = typeof r.shared_data === 'string' ? JSON.parse(r.shared_data) : r.shared_data;
            // Les activités ne référencent pas un post source. À l'inverse,
            // passio_media seul n'est jamais un snapshot de republication.
            return partage && typeof partage === "object" && !Array.isArray(partage)
              && (r.shared_from_post_id || (partage.kind === "event" && typeof partage.id === "string" && partage.id))
              ? partage : null;
          } catch(e) {
            console.warn("Failed to parse shared_data:", e);
            return null;
          }
        })() }),
      };
      if (idx >= data.length) return loadedPost;
      // Mes publications vivent AUSSI dans `userPosts`, que `findPostAnywhere`
      // préfère : le total exact s'y écrit, sinon la discussion s'ouvre sur un
      // total recalé à la page (30) au lieu du compte serveur. Le compte de
      // « j'aime » s'y écrit plus bas, par `_postLikeReconcileLoaded` (app-03),
      // et seulement s'il est retenu (aucun geste en vol, réponse la plus fraîche).
      if (Number.isSafeInteger(loadedPost.commentsTotal) && state.userPosts) {
        state.userPosts.forEach(function (u) { if (u && u.id === r.id) u.commentsTotal = loadedPost.commentsTotal; });
      }
      if (loadedPost.eventId && r.author_id === MY_UID) {
        const copie = (state.userPosts || []).find(u => u.id === r.id && u.authorId === r.author_id);
        if (copie && (copie.eventId !== loadedPost.eventId || copie.sortieARelier)) {
          copie.eventId = loadedPost.eventId;
          delete copie.sortieARelier;
          saveState();
        }
      }
      // RV-39 : et les réactions d'AUTRUI, que la pastille y lit. Avant, elle
      // ne montrait sur l'appareil qui a publié que ce qui était arrivé en
      // direct. Seulement si cette lecture a vraiment LU les réactions : une
      // liste vide d'échec n'est pas une absence. Mes entrées restent les miennes.
      if (cpl.reactionsLues === true && typeof _recopierReactionsAutrui === "function") {
        _recopierReactionsAutrui(r.id, loadedPost.reactions, reactionsAvant);
      }
      const carte = _postLikeReconcileLoaded(loadedPost, likeReadTokens.get(r.id), cpl.likesLusLe);
      _feedRevisionsAffichees.set(carte, [r.xmin, r.profiles?.xmin, _pmpRef && _pmpPresentation ? r.media_url : ""].join(":"));
      return carte;
    });
    const parId = new Map(cartes.map(p => [p.id, p]));
    const page = cartes.slice(0, data.length);
    for (const p of page) {
      const source = p.sharedReel && parId.get(p.sharedReel);
      if (!p.sharedReel) continue;
      if (source && source !== p) {
        // Une référence circulaire ne doit jamais entrer dans l'état client.
        const { _originalCite, ...original } = source;
        p._originalCite = original;
      } else if (sourcesLues) {
        p._originalCite = null;
      }
    }
    return page;
  } catch(e) {
    if (options.propagerErreur) throw e;
    // Une exception qui n'est pas réseau ne dit rien du réseau : verdict inchangé.
    if (teteSeq && teteSeq > _feedTeteDerniereServie && estEchecReseau(e)) noterLectureTeteFil(true);
    return [];
  }
}

// ── Compléments d'une page de fil : compteurs, mon like, aperçus, réactions ──
// Avant le 2026-09-21, une page de 20 publications coûtait QUATRE lectures
// après celle des posts : TOUTES les lignes de `post_likes` (pour compter et
// savoir si j'ai aimé), jusqu'à 200 commentaires avec leur contenu (pour en
// montrer deux), les réactions, puis les profils — un volume qui grandit avec le
// succès des publications, pas avec ce que le lecteur regarde. La fonction SQL
// `fil_compteurs` (migrations/migration_fil_compteurs_2026-09-21.sql, SECURITY
// INVOKER : la RLS de chaque table s'applique telle quelle) rend en UNE lecture,
// par publication : le compte exact de likes, ma ligne, le compte exact de
// commentaires, les DEUX aperçus les plus récents et les réactions du post.
// ⚠️ Le compte de commentaires est celui des lignes que la RLS me montre — comme
// le GET d'avant, ni plus ni moins.
// Tant que la fonction n'est pas en base (PGRST202), on retombe sur les lectures
// d'avant et on le MÉMORISE pour la release : un seul 404 par session, jamais un
// par page.
// ⚠️ UNE ERREUR DE CHARGE N'EST PAS UNE ABSENCE (D14-01, revérification du
// 2026-11-20). Jusque-là, un délai, un 503 ou un refus retombait AUSSI sur les
// lectures d'avant pour la page — trois lectures sous RLS, contrôle par ligne,
// `post_likes` sans limite — et, après trois échecs, toute la session y passait.
// Quand la base sature, chaque onglet remplaçait donc un appel bon marché par le
// chemin coûteux d'avant la correction, à la même cadence ; et comme ce repli
// « réussissait », le filet du fil ne reculait pas. Désormais : on GARDE les
// compteurs déjà affichés (`source: "echec"`, la copie précédente fait foi), on
// ne relit RIEN d'autre, et la fonction n'est retentée qu'après un recul
// exponentiel avec gigue (`reculSurErreur`, app-02). Le filet du fil compte ce
// tour comme un échec (`_filComplementsDegradesSeq`) et recule lui aussi.
// Une erreur DURABLE (4xx, 42501, PGRST203…) n'est pas une charge : elle prend
// le chemin d'avant comme une absence (`_filCompteursErreurPassagere`).
const FIL_COMPTEURS_ABSENTE_CLE = "passio_fil_compteurs_absente";
// Nombre d'aperçus de commentaires que la carte du fil peint (`renderPostHTML`,
// app-02 : `slice(0, 2)`) — ceux dont `supaLoadPosts` lit les interactions.
const FIL_APERCUS_PEINTS = 2;
// Base du recul de la fonction après un échec (hors « absente ») : 30 s au
// premier échec (15 s × 2), puis ×2, plafond 10 min, gigue ±20 %.
const FIL_COMPTEURS_RECUL_BASE_MS = 15000;
let _filCompteursEchecs = 0;          // échecs consécutifs (hors « absente »)
let _filCompteursProchainEssai = 0;   // Date.now() avant lequel on ne retente pas
// Compte MONOTONE des appels `fil_compteurs` réellement partis et en échec
// (l'attente du recul n'en est pas un) : le filet du fil le relit avant et après son tour pour savoir s'il a
// été dégradé, sans qu'une exception fasse perdre les publications lues.
window._filComplementsDegradesSeq = 0;
window._filComplementsReculSeq = 0;
// `reactionsLues` (RV-39) : la liste `reactions` est-elle la réponse du serveur ?
// Faux ici : une publication absente de la réponse n'a rien prouvé.
function _complementFilVide() {
  return { likes: 0, aime: false, commentaires: undefined, apercus: [], reactions: [], reactionsLues: false };
}
// ⚠️ `window.PASSIO_RELEASE` est un OBJET en production ({ schema, buildId,
// commit… }) : `String()` en ferait « [object Object] », une clé identique
// d'une release à l'autre — et la fonction, appliquée entre-temps, ne serait
// plus jamais tentée tant que l'onglet vit. Même autorité que le cache du
// référentiel (`idbPassionsRelease`, js/idb-store.js) : identifiant de build.
function _filCompteursCleRelease() {
  try {
    var r = (typeof window.idbPassionsRelease === "function") ? window.idbPassionsRelease() : "";
    return r || "dev";
  } catch (e) { return "dev"; }
}
// La mémorisation porte la release ET l'heure : une migration appliquée après
// le déploiement du client est retentée à l'heure suivante, sans rechargement.
const FIL_COMPTEURS_ABSENTE_TTL_MS = 60 * 60 * 1000;
function _filCompteursMemoAbsence() {
  try {
    const brut = sessionStorage.getItem(FIL_COMPTEURS_ABSENTE_CLE);
    if (!brut) return false;
    const i = brut.lastIndexOf("@");
    const release = i === -1 ? brut : brut.slice(0, i), depuis = i === -1 ? 0 : Number(brut.slice(i + 1));
    if (release !== _filCompteursCleRelease()) return false;
    return Number.isFinite(depuis) && depuis > 0 && Date.now() - depuis < FIL_COMPTEURS_ABSENTE_TTL_MS;
  } catch (e) { return false; }
}
function _filCompteursNoterAbsence() {
  try { sessionStorage.setItem(FIL_COMPTEURS_ABSENTE_CLE, _filCompteursCleRelease() + "@" + Date.now()); } catch (e) {}
}
// PGRST202 = « fonction introuvable dans le cache de schéma » ; 42883 = la
// base elle-même ne la connaît pas (retirée avant le rechargement du cache).
// Dans les deux cas la migration n'est pas (plus) sur ce projet.
function _erreurFonctionAbsente(err) {
  if (!err) return false;
  if (err.code === "PGRST202" || err.code === "42883") return true;
  return /could not find the function/i.test(String(err.message || ""));
}
// ⚠️ UNE ERREUR DURABLE N'EST PAS UNE CHARGE (contre-revue du 2026-11-20). Seule
// une erreur PASSAGÈRE justifie de reculer en gardant les compteurs : réseau ou
// délai (aucun code), 5xx/401/408/429 sans code, 57014 (délai de requête), classes
// 53 (ressources), 08 (connexion), 40 (sérialisation), PGRST000-003 (pool,
// connexion), PGRST3xx (jeton expiré ou invalide : le rafraîchissement de session
// la règle, et le chemin d'avant échouerait de même). Tout autre code ou 4xx — 42501 après un droit retiré, PGRST203
// (surcharge ambiguë), 42703… — ne se règle pas en attendant : reculer « sans
// repli » figeait le fil à 0 pour toute publication neuve, indéfiniment, et
// faisait monter le filet du fil à 10 min. Une erreur durable se traite donc
// comme une absence : chemin d'avant, mémorisé pour l'heure (TTL ci-dessus).
function _filCompteursErreurPassagere(err, status) {
  if (!err) return true;
  var code = (typeof err.code === "string") ? err.code : "";
  var st = Number(status != null ? status : err.status);
  // Revue second modèle (2026-11-20) : un 5xx est TOUJOURS passager, même avec
  // un SQLSTATE (57P03 « serveur indisponible » rendait la fonction « absente »
  // et rouvrait le chemin coûteux pendant une heure, en pleine panne).
  if (Number.isFinite(st) && st >= 500) return true;
  if (code) return code === "57014" || code === "55P03" || /^57P0[1-3]$/.test(code) || /^(53|08|40)/.test(code) || /^PGRST00[0-3]$/.test(code) || /^PGRST3[0-9][0-9]$/.test(code);
  if (Number.isFinite(st) && st >= 400 && st < 500 && st !== 401 && st !== 408 && st !== 429) return false;
  return true;
}
// ── D14-01, SUITE (2026-11-22) : LES LECTURES GROUPÉES ───────────────────────
// Réactions (`interactions_cibles`) et stories (`story_activite`,
// `story_commentaires_lire`, `story_nb_commentaires`) : des fonctions qui
// appliquent la MÊME règle de lecture que la table, mais décident la visibilité
// une fois par cible au lieu d'une fois par ligne.
// Rend la réponse de la fonction, ou `null` quand il faut reprendre la lecture
// d'avant : fonction absente (base pas encore migrée) ou refusée DURABLEMENT,
// mémorisé pour la session. ⚠️ Une erreur PASSAGÈRE (charge, réseau) est rendue
// telle quelle : elle ne rouvre JAMAIS la lecture d'avant, plus coûteuse — c'est
// la leçon du repli du fil (contre-vérification du 2026-11-20).
var _lecturesGroupeesIndispo = {};
// La borne de cibles de `interactions_cibles` (migration du 2026-11-22).
const INTERACTIONS_CIBLES_MAX = 300;
async function _lectureGroupee(nom, params, lectureValide) {
  if (_lecturesGroupeesIndispo[nom]) return null;
  var r = null;
  try { r = await supa.rpc(nom, params); } catch (e) { return { data: null, error: { message: String((e && e.message) || e) } }; }
  if (lectureValide && !lectureValide()) return null;
  if (!r) return { data: null, error: { message: "réponse vide" } };
  if (r.error && !_filCompteursErreurPassagere(r.error, r.status)) {
    _lecturesGroupeesIndispo[nom] = true;
    try { diagLog("lecture_groupee_indisponible " + nom + " " + String(r.error.code || r.status || "")); } catch (_e) {}
    return null;
  }
  return r;
}
// ⚠️ UN SEUL RECUL POUR LA FONCTION, QUEL QUE SOIT L'APPELANT (contre-revue du
// 2026-11-20). Le fil (`_chargerComplementsFil`) et les cartes (app-03,
// `_postLikeLireGroupe`) appellent la même fonction : chacun tapait la fonction
// saturée sur son propre calendrier, et un succès de l'un ne levait pas le
// recul de l'autre. Ils lisent et écrivent désormais le même état ; une rafale
// d'échecs concurrents (fil, profil et Bobines au démarrage) ne compte qu'UN
// échec par fenêtre de recul.
function _filCompteursEnRecul() {
  return _filCompteursEchecs > 0 && Date.now() < _filCompteursProchainEssai;
}
function _filCompteursNoterSucces() {
  _filCompteursEchecs = 0;
  _filCompteursProchainEssai = 0;
}
async function _chargerComplementsFil(postIds) {
  const parPost = new Map();
  const ids = [...new Set((postIds || []).filter(Boolean))];
  const out = { parPost, auteursApercus: [], source: "vide" };
  if (!ids.length) return out;
  // Le chemin d'avant ne sert plus que quand la fonction N'EXISTE PAS (ou sans
  // SDK réel) : jamais sur une erreur de charge.
  const legacy = !window._supaReal || _filCompteursMemoAbsence();
  if (!legacy) {
    // Recul en cours (partagé avec les cartes) : aucune lecture des compteurs,
    // ceux affichés restent. L'ATTENTE n'est pas un échec du filet : aucun appel
    // n'est parti (seul un appel réellement en échec le fait reculer).
    if (_filCompteursEnRecul()) return _complementsFilEnEchec(out, false);
    try {
      // POST, jamais GET : un identifiant de publication est un texte choisi par
      // son auteur ; la forme `{a,b}` d'un tableau en paramètre d'URL casserait
      // sur une virgule ou une accolade. Le corps JSON les transporte tels quels.
      const debutLecture = Date.now();
      const { data, error, status } = await supa.rpc("fil_compteurs", { _post_ids: ids });
      if (!error && Array.isArray(data)) {
        data.forEach(function (row) {
          if (!row || !row.post_id) return;
          const likesLus = Number.isSafeInteger(row.likes) && row.likes >= 0;
          parPost.set(row.post_id, {
            likes: likesLus ? row.likes : 0,
            likesLusLe: likesLus ? debutLecture : 0,
            aime: row.aime === true,
            commentaires: Number.isSafeInteger(row.commentaires) && row.commentaires >= 0 ? row.commentaires : undefined,
            apercus: Array.isArray(row.apercus) ? row.apercus.filter(function (c) { return c && c.id; }) : [],
            reactions: Array.isArray(row.reactions)
              ? row.reactions.filter(function (x) { return x && (x.kind === "emoji" || x.kind === "gif") && x.payload; })
              : [],
            // Toutes les réactions de la publication (la fonction n'en borne
            // pas le nombre) : une liste absente n'est pas une liste vide.
            reactionsLues: Array.isArray(row.reactions),
          });
        });
        _filCompteursNoterSucces();
        out.source = "rpc";
        out.auteursApercus = [].concat(...Array.from(parPost.values()).map(function (c) { return c.apercus.map(function (a) { return a.author_id; }); }));
        return out;
      }
      if (error && _erreurFonctionAbsente(error)) {
        _filCompteursNoterAbsence();
        diagLog("fil_compteurs: fonction absente sur ce projet, repli sur les lectures d'avant pour la session");
        return _chargerComplementsFilLegacy(ids, out);
      }
      if (error && !_filCompteursErreurPassagere(error, status)) {
        // Erreur durable (droit retiré, surcharge ambiguë…) : attendre ne la
        // règle pas. Chemin d'avant, mémorisé pour l'heure comme une absence.
        _filCompteursNoterAbsence();
        diagLog("fil_compteurs: erreur durable " + String(error.code || status || "") + ", repli sur les lectures d'avant pour l'heure");
        return _chargerComplementsFilLegacy(ids, out);
      }
      _filCompteursNoterEchec((error && error.message) || "réponse invalide");
    } catch (e) {
      _filCompteursNoterEchec(e && e.message);
    }
    return _complementsFilEnEchec(out, true);
  }
  return _chargerComplementsFilLegacy(ids, out);
}
function _filCompteursNoterEchec(motif) {
  // Un échec arrivé PENDANT une fenêtre de recul (appel concurrent parti avant
  // le premier échec) ne compte pas : une rafale vaut un échec, pas n.
  if (_filCompteursEnRecul()) return;
  _filCompteursEchecs++;
  const attente = (typeof reculSurErreur === "function")
    ? reculSurErreur(FIL_COMPTEURS_RECUL_BASE_MS, _filCompteursEchecs, Math.random())
    : FIL_COMPTEURS_RECUL_BASE_MS * 2;
  _filCompteursProchainEssai = Date.now() + attente;
  try { diagLog("fil_compteurs: " + (motif || "erreur") + " (échec " + _filCompteursEchecs + ", compteurs affichés conservés, nouvel essai dans " + Math.round(attente / 1000) + " s)"); } catch (_e) {}
}
// Une page servie SANS compléments frais : `supaLoadPosts` reprend, publication
// par publication, ce que la copie précédente portait (`_complementConserve`).
// `appelEchoue` : un appel est réellement parti et a échoué — seul cas compté
// pour le filet du fil (`_filComplementsDegradesSeq`).
function _complementsFilEnEchec(out, appelEchoue) {
  out.source = "echec";
  out.auteursApercus = [];
  if (appelEchoue) window._filComplementsDegradesSeq = (window._filComplementsDegradesSeq || 0) + 1;
  // Revue second modèle (2026-11-20) : l'ATTENTE du recul n'est pas un échec
  // compté (le recul partagé n'est pas prolongé), mais le filet du fil doit la
  // voir pour reculer lui aussi au lieu de relire `posts` à pleine cadence.
  else window._filComplementsReculSeq = (window._filComplementsReculSeq || 0) + 1;
  return out;
}
// Les compléments d'une publication quand la lecture a échoué : ceux de sa copie
// précédente (compteurs, mon like, aperçus, réactions, total), sinon le vide.
// `reactionsLues: false` : rien n'a été lu, `supaLoadPosts` ne recopie rien.
function _complementConserve(postId) {
  const avant = (typeof findPostAnywhere === "function") ? findPostAnywhere(postId) : null;
  if (!avant) return null;
  return {
    likes: Number.isSafeInteger(avant.likes) && avant.likes >= 0 ? avant.likes : 0,
    aime: avant.liked === true,
    commentaires: Number.isSafeInteger(avant.commentsTotal) ? avant.commentsTotal : undefined,
    commentairesAvant: Array.isArray(avant.comments) ? avant.comments.slice() : [],
    suite: Object.prototype.hasOwnProperty.call(avant, "_commentsSuite") ? avant._commentsSuite : undefined,
    pagine: avant._commentsPagine === true,
    reactionsAvant: Array.isArray(avant.reactions) ? avant.reactions.slice() : [],
    apercus: [], reactions: [], reactionsLues: false,
  };
}
// La copie précédente d'une publication porte-t-elle une discussion CHARGÉE
// (page de 30 ou plus, curseur posé par la modale/le détail) ? Si oui, on la
// garde et on y glisse les aperçus qu'elle n'a pas encore (un commentaire
// arrivé depuis). Sinon, null : les aperçus suffisent.
function _discussionChargee(postId, apercus, profils) {
  try {
    const avant = (typeof findPostAnywhere === "function") ? findPostAnywhere(postId) : null;
    if (!avant || !Array.isArray(avant.comments) || !Object.prototype.hasOwnProperty.call(avant, "_commentsSuite")) return null;
    // Chargée dans CETTE session seulement : une liste persistée (mes posts)
    // d'une session précédente est périmée, les aperçus frais priment.
    if (!window._cmtThreadLoadedAt || !window._cmtThreadLoadedAt[postId]) return null;
    const serveur = avant.comments.filter(function (c) { return c && c.fromSupabase; }).length;
    if (serveur <= (apercus || []).length) return null;
    const connus = new Set(avant.comments.map(function (c) { return c && c.id; }));
    const nouveaux = (apercus || []).filter(function (c) { return !connus.has(c.id); }).map(function (c) {
      const cp = (profils && profils[c.author_id]) || {};
      return { id: c.id, authorId: c.author_id, authorName: cp.username || "Profil", authorEmoji: cp.emoji || "✨", text: c.content || "", content: c.content || "", createdAt: supaTs(c.created_at), fromSupabase: true };
    });
    const comments = nouveaux.concat(avant.comments).sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
    return { comments, suite: avant._commentsSuite || null, pagine: avant._commentsPagine === true };
  } catch (e) { return null; }
}
// Le chemin d'avant, tel quel : quatre lectures, listes entières, 200
// commentaires au plus pour toute la page (donc un compte FAUX au-delà — c'est
// précisément ce que `fil_compteurs` corrige). Sans `commentsTotal` : l'affichage
// compte la liste, comme avant.
// Limite EXPLICITE de la lecture des réactions du repli, deux fois sous `max-rows`
// (1 000) : une réponse qui l'atteint est peut-être tronquée, et une limite serveur
// plus basse que prévu ne doit pas la faire passer pour complète (même règle que
// la lecture des identifiants de R37).
const FIL_REPLI_LIGNES_MAX = 500;
async function _chargerComplementsFilLegacy(postIds, out) {
  let likesData = [], commentsData = [], reactsData = [], reactionsLues = false;
  try {
    const [likesRes, commentsRes, reactsRes] = await Promise.all([
      supa.from("post_likes").select("post_id, user_id").in("post_id", postIds),
      // ⚠️ PAS d'embed profiles(...) : post_comments n'a pas de FK vers profiles
      // en prod → 400 (commentsData restait vide → posts du feed à "0 commentaire").
      supa.from("post_comments").select("post_id, id, author_id, content, created_at").in("post_id", postIds).order("created_at", { ascending: false }).limit(200),
      // Réactions emoji/GIF portées par les POSTS (convention comment_id === post_id
      // dans comment_interactions) → pastille « 😍 N » visible cross-compte.
      // `id`, `post_id` : l'index des retraits en direct (R37, `_ciIndexer`).
      supa.from("comment_interactions").select("id, comment_id, post_id, user_id, kind, payload, created_at").in("comment_id", postIds).limit(FIL_REPLI_LIGNES_MAX),
    ]);
    likesData = likesRes.data || [];
    commentsData = commentsRes.data || [];
    reactsData = (typeof _ciSansTombees === "function") ? _ciSansTombees(reactsRes.data || []) : (reactsRes.data || []);
    if (typeof _ciIndexer === "function") reactsData.forEach(function (x) { if (x && (x.kind === "emoji" || x.kind === "gif")) _ciIndexer(x); });
    // RV-39 : une lecture en ÉCHEC rend `data: null` et ressemblait à « aucune
    // réaction » ; une réponse à la borne ne prouve aucune absence. Dans les
    // deux cas, `supaLoadPosts` ne recopie rien dans mes copies.
    reactionsLues = !!reactsRes && !reactsRes.error && Array.isArray(reactsRes.data) && reactsRes.data.length < FIL_REPLI_LIGNES_MAX;
  } catch(e) {}
  const moi = typeof MY_UID !== "undefined" ? MY_UID : null;
  postIds.forEach(function (id) {
    const postLikes = likesData.filter(l => l.post_id === id);
    out.parPost.set(id, {
      likes: postLikes.length,
      aime: postLikes.some(l => l.user_id === moi),
      commentaires: undefined,
      apercus: commentsData.filter(c => c.post_id === id),
      reactions: reactsData.filter(x => x.comment_id === id && (x.kind === "emoji" || x.kind === "gif") && x.payload),
      reactionsLues,
    });
  });
  out.source = "legacy";
  out.auteursApercus = commentsData.map(c => c.author_id);
  return out;
}

// ---- LIKES ----
// ⚠️ L'écriture d'un like vit dans app-03 (`supaSetPostLike`), PAS ici : elle doit
// suivre l'INTENTION de l'utilisateur, jamais la re-déduire d'une lecture préalable
// de post_likes (fiche « Like : l'écriture serveur suit l'INTENTION » de
// docs/PIEGES_CONNUS.md). Ne pas réintroduire de toggle par relecture dans ce fichier.
async function supaGetLikeCount(postId) {
  try {
    const { count } = await supa.from("post_likes").select("*", { count: "exact", head: true }).eq("post_id", postId);
    return count || 0;
  } catch(e) { return 0; }
}

// ---- COMMENTAIRES ----
// Renvoie true si l'insertion serveur a réussi, false sinon (offline / erreur /
// backend pas encore prêt) → permet à la file d'attente (#14) de réessayer.
async function supaAddComment(postId, content, commentId) {
  if (typeof supa === "undefined" || !supa || !MY_UID || !window._supaReal) return false;
  // Flux « comment_post » : ouvert à l'écriture RÉELLE, fermé à son verdict
  // (2026-11-06, contrats-actions.js). Chaque essai de la file est un flux.
  let _cmtCid = null;
  try { if (window.tel && tel.flowStart) _cmtCid = tel.flowStart("comment_post", { postId: postId }); } catch (e) {}
  // La file des commentaires rejoue l'envoi : un réseau absent est une ATTENTE
  // (« hors_ligne », contrat comment_post), le limiteur un refus légitime.
  const _cmtRegle = (ok, err) => {
    try {
      let code = !ok && typeof _codeEchecEcriture === "function" ? _codeEchecEcriture(err) : null;
      if (!ok && !code && err && String(err.code) === "42501") {
        const auteur = typeof findPostAnywhere === "function" ? (findPostAnywhere(postId) || {}).authorId : null;
        if (auteur && typeof isBlocked === "function" && isBlocked(auteur)) code = "bloque";
      }
      if (_cmtCid && window.tel && code === "reseau") { tel.step(_cmtCid, "queued", "ok", { rc: "hors_ligne" }); tel.flowEnd(_cmtCid, "pending"); }
      else if (_cmtCid && window.tel && tel.settle) tel.settle(_cmtCid, "saved", ok, code ? { code, message: code } : (err || null));
    } catch (e) {}
    _cmtCid = null;
  };
  try {
    await supaEnsureProfileExists();
    const { error } = await supa.from("post_comments").insert({
      // ⚠️ id ALIGNÉ avec le commentaire local (commentId) pour pouvoir rattacher
      // les interactions cross-compte (like/réponse/emoji) au même id partout.
      id: commentId || ("c_" + uid()), post_id: postId, author_id: MY_UID, content,
      created_at: new Date().toISOString(),
    });
    if (error) {
      // Réponse perdue puis renvoi : la ligne est déjà là, et c'est la mienne
      // (_conflitClePrimaire + _ligneDejaEnBase, app-02). Les mentions ne
      // partent qu'APRÈS une réponse positive : l'essai dont la réponse s'est
      // perdue ne les a donc pas envoyées — elles partent maintenant, une fois.
      const dejaLa = !!commentId && _conflitClePrimaire(error, "post_comments") && await _ligneDejaEnBase("post_comments", commentId, "author_id", MY_UID);
      if (!dejaLa) { console.warn("Comment error:", error.message); _cmtRegle(false, error); return false; }
      try { if (window.tel && _cmtCid) tel.step(_cmtCid, "deja_en_base", "ok"); } catch (e) {}
    }
    _cmtRegle(true);
    // ASTRA-24 : les mentions, maintenant que le commentaire existe en base.
    try { if (typeof _notifyCommentMentions === "function") _notifyCommentMentions(postId, content); } catch (e) {}
    return true;
  } catch(e) { console.warn("Comment error:", e); _cmtRegle(false, e); return false; }
}

// ───────── Interactions sur les commentaires (like / réponse / emoji) ─────────
// Stockées dans comment_interactions (RLS owner) → propagées à tous les comptes.
// L'écriture AVEC son verdict : { ok } ou { ok: false, code, message, indice,
// reseau }, ou { ok: false, horsLigne: true } quand rien n'est parti (pas de
// client réel). Le SDK ne LÈVE PAS sur un refus (RLS, contrainte, garde) : son
// `error` se LIT, sinon le geste reste « réussi » à l'écran et disparaît au
// rechargement — c'était RV-38 : chaque épingle refusée en 23514, en silence.
async function supaEcrireInteraction(commentId, postId, kind, payload) {
  if (typeof supa === "undefined" || !supa || !MY_UID || !window._supaReal) return { ok: false, horsLigne: true };
  // Émission d'une interaction de commentaire (like/réponse/emoji) — sur un POST,
  // comment_id === post_id. Apparié à recv_cint (autre appareil) par le pilotage.
  try { window.tel && tel.action("cint", { commentId: commentId, postId: postId || null, ck: kind }); } catch (e) {}
  // ⚠️ LE FLUX SE FERME AU VERDICT (2026-11-06). Son identifiant était JETÉ :
  // chaque réaction ouvrait un flux sans fin, que le pilotage aurait lu
  // « sans verdict » pour toujours — mesuré en production le 2026-11-03, une
  // réaction enregistrée en base, son flux réduit à son début. Contrat :
  // supabase/functions/_shared/contrats-actions.js (cint) ; garde :
  // scripts/audit-contrats-actions.mjs (un `flowStart` dont le retour n'est pas
  // gardé fait échouer la CI).
  let _cintCid = null;
  try { if (window.tel && tel.flowStart) _cintCid = tel.flowStart("cint", { commentId: commentId, postId: postId || null, ck: kind }); } catch (e) {}
  // Un échec réseau ou un refus du limiteur porte son CODE FERMÉ (_codeEchecEcriture, app-02).
  const _cintRegle = (ok, err) => {
    try {
      const code = !ok && typeof _codeEchecEcriture === "function" ? _codeEchecEcriture(err) : null;
      if (_cintCid && window.tel && tel.settle) tel.settle(_cintCid, "saved", ok, code ? { code, message: code } : (err || null));
    } catch (e) {}
    _cintCid = null;
  };
  try {
    const { error } = await supa.from("comment_interactions").insert({
      id: "ci_" + uid(), comment_id: commentId, post_id: postId || null,
      // payload ≤ 500 : contrainte serveur ci_payload_len_check (migration_anti_flood_interactions).
      // Sans troncature, une réponse longue serait rejetée en silence (erreur avalée → return false).
      // ⚠️ slice(0,500) UTF-16 peut couper une paire de substitution en plein milieu
      // d'un emoji (ex. 😍 = 2 unités) → demi-surrogate orphelin = « ￿ » à l'affichage.
      // _truncU16Safe retire ce demi-caractère en fin de chaîne (intégrité emoji).
      user_id: MY_UID, kind: kind, payload: payload ? _truncU16Safe(String(payload), 500) : null,
      created_at: new Date().toISOString(),
    });
    if (error) {
      _cintRegle(false, error);
      return { ok: false, code: typeof error.code === "string" ? error.code : null, message: String(error.message || ""),
        indice: String(error.hint || ""), reseau: typeof estEchecReseau === "function" && estEchecReseau(error) };
    }
    _cintRegle(true);
    return { ok: true };
  } catch (e) {
    _cintRegle(false, e);
    return { ok: false, code: null, message: String((e && e.message) || e || ""), indice: "",
      reseau: typeof estEchecReseau === "function" && estEchecReseau(e) };
  }
}
// La forme historique (un booléen), pour les appelants qui ne lisent pas le verdict.
async function supaCommentInteract(commentId, postId, kind, payload) {
  return (await supaEcrireInteraction(commentId, postId, kind, payload)).ok === true;
}
async function supaCommentRemoveLike(commentId) {
  try {
    if (typeof supa === "undefined" || !supa || !MY_UID || !window._supaReal) return;
    await supa.from("comment_interactions").delete().eq("comment_id", commentId).eq("user_id", MY_UID).eq("kind", "like");
  } catch(e) {}
}
// Retire MES réactions emoji/gif sur un post ou un commentaire (comment_id = id de
// la cible ; pour un post, comment_id === post_id). Permet d'appliquer « une seule
// réaction par personne » : on efface l'ancienne avant d'insérer la nouvelle, sinon
// le journal append-only de comment_interactions accumulerait plusieurs réactions
// du même compte (bug « plusieurs emojis sur un post »).
async function supaCommentRemoveReactions(commentId) {
  try {
    if (typeof supa === "undefined" || !supa || !MY_UID || !window._supaReal) return;
    await supa.from("comment_interactions").delete().eq("comment_id", commentId).eq("user_id", MY_UID).eq("kind", "emoji");
  } catch(e) {}
}
// Charge les interactions de plusieurs commentaires → { [cid]: {likes,likedBy,replies,emojis} }.
// ⚠️ `null` quand la lecture n'a pas eu lieu (pas de client réel) ou a ÉCHOUÉ :
// rien n'est connu, et l'appelant ne doit rien en conclure. `{}` veut dire « lue,
// et rien ». Une source illisible n'est pas une source calme : lue comme « aucune
// épingle », une panne retirait l'épingle de l'écran (RV-38).
async function supaLoadCommentInteractions(commentIds, lectureValide) {
  var out = {};
  var lu = false;
  let courante;
  try {
    var uniq = [...new Set((commentIds || []).filter(Boolean))];
    if (!uniq.length) return out;
    if (typeof supa === "undefined" || !supa || !window._supaReal) return null;
    courante = _ciGardeLecture(lectureValide);
    if (!courante()) return null;
    // `id` et `post_id` (R37, 2026-11-05) : un DELETE temps réel n'apporte que
    // l'identifiant de la ligne ; c'est cette lecture qui permet de savoir ce
    // qu'il retire (`_ciIndexer`, app-04). Sans eux, aucun retrait d'un autre
    // compte ne se voit avant la réouverture de la discussion.
    // D14-01 (2026-11-22) : la fonction groupée d'abord (visibilité une fois par
    // couple commentaire/fil), la lecture d'avant si elle est indisponible. ⚠️ La
    // fonction ne lit que 300 cibles : au-delà, celles qui manqueraient paraîtraient
    // sans interaction — la lecture d'avant prend alors toute la liste.
    var res = uniq.length <= INTERACTIONS_CIBLES_MAX
      ? await _lectureGroupee("interactions_cibles", { _comment_ids: uniq, _kinds: null, _limite: 1000 }, courante)
      : null;
    if (!courante()) return null;
    if (!res) res = await supa.from("comment_interactions").select("id,comment_id,post_id,user_id,kind,payload,created_at").in("comment_id", uniq).order("created_at", { ascending: true });
    if (!courante()) return null;
    if (!res || res.error) {
      try { diagLog("ci_lecture : " + String((res && res.error && (res.error.code || res.error.message)) || "réponse vide")); } catch (_e) {}
      return null;
    }
    lu = true;
    // Une ligne dont le DELETE est déjà arrivé (pendant cette lecture) est morte,
    // même si l'instantané de la réponse la porte encore (contre-revue R37).
    var lignesCi = (typeof _ciSansTombees === "function") ? _ciSansTombees(res.data || []) : (res.data || []);
    lignesCi.forEach(function(r){
      if (typeof _ciIndexer === "function") _ciIndexer(r);
      var o = out[r.comment_id] || (out[r.comment_id] = { likes: 0, likedBy: [], replies: [], emojis: [] });
      var ci = r.id || null;
      if (r.kind === "like") { o.likes++; o.likedBy.push(r.user_id); }
      else if (r.kind === "reply") o.replies.push({ id: "srep_" + r.created_at, ci: ci, authorId: r.user_id, text: r.payload || "", createdAt: supaTs(r.created_at) });
      else if (r.kind === "emoji" && r.payload) o.replies.push({ id: "semoji_" + r.created_at + "_" + r.user_id, ci: ci, authorId: r.user_id, text: r.payload, type: "emoji_reaction", createdAt: supaTs(r.created_at) });
      else if (r.kind === "gif" && r.payload) o.replies.push({ id: "sgif_" + r.created_at + "_" + r.user_id, ci: ci, authorId: r.user_id, text: r.payload, type: "gif_reaction", createdAt: supaTs(r.created_at) });
      // #11 épingle (RV-38) : les lignes « pin » ne se lisent pas ici, commentaire par
      // commentaire, mais par FIL (`supaLireEpingleFil`) — une page de 30 n'en porte
      // qu'une partie. Elles restent indexées ci-dessus (R37).
    });
    // Partir des réponses retenues, pas des lignes brutes : les compteurs,
    // épingles et retraits n'affichent pas le profil de l'auteur.
    const auteurs = new Set();
    for (const c of Object.values(out)) for (const reponse of c.replies) auteurs.add(reponse.authorId);
    var unknownIds = [...auteurs]
      .filter(function(id){ return id && id !== MY_UID && !(typeof userById === "function" && userById(id)); });
    if (unknownIds.length) await _resolveProfilesByIds(unknownIds, courante);
  } catch(e) {
    try { diagLog("ci_lecture : " + (e && e.message)); } catch (_e) {}
    if (!lu) return null;
  }
  return courante() ? out : null;
}
// #11 épingle (RV-38) : les lignes « pin » du PROPRIÉTAIRE du fil, DANS ce fil, de
// la plus récente à la plus ancienne — la règle (`_epingleDesLignes`, app-04) ne
// regarde que la tête. ⚠️ `null` quand la lecture n'a pas eu lieu ou a échoué :
// rien n'est connu, et rien ne change à l'écran. Une ligne d'un autre compte ou
// d'un autre fil n'est jamais demandée. Indexées (R37) : leur retrait (une purge)
// est reconnu sans relecture.
const EPINGLE_LIGNES_MAX = 50;
async function supaLireEpingleFil(fil, proprio) {
  if (!fil || !proprio || typeof supa === "undefined" || !supa || !window._supaReal) return null;
  try {
    const courante = _ciGardeLecture();
    var res = await supa.from("comment_interactions").select("id,comment_id,post_id,user_id,kind,payload,created_at")
      .eq("post_id", fil).eq("kind", "pin").eq("user_id", proprio)
      .order("created_at", { ascending: false }).order("id", { ascending: false }).limit(EPINGLE_LIGNES_MAX);
    if (!courante()) return null;
    if (!res || res.error) {
      try { diagLog("epingle_lecture : " + String((res && res.error && (res.error.code || res.error.message)) || "réponse vide")); } catch (_e) {}
      return null;
    }
    var lignes = (typeof _ciSansTombees === "function") ? _ciSansTombees(res.data || []) : (res.data || []);
    if (typeof _ciIndexer === "function") lignes.forEach(function (r) { _ciIndexer(r); });
    return lignes;
  } catch (e) {
    try { diagLog("epingle_lecture : " + (e && e.message)); } catch (_e) {}
    return null;
  }
}
// Un commentaire de publication par son identifiant : l'épinglé, quand il est
// plus ancien que la première page (RV-38). La forme de `supaLoadComments` ;
// null s'il est absent (supprimé) ou si la lecture échoue.
// Rend le commentaire, `false` quand la base dit qu'il N'EXISTE PAS (lecture
// réussie, aucune ligne), `null` quand on ne sait pas (pas de base, échec) : une
// lecture en échec n'est pas une preuve d'absence (RV-38, l'épinglé gardé).
async function supaLireCommentaire(postId, commentId) {
  if (!postId || !commentId || typeof supa === "undefined" || !supa || !window._supaReal) return null;
  try {
    const courante = _ciGardeLecture();
    const { data, error } = await supa.from("post_comments").select("id, post_id, author_id, content, created_at")
      .eq("id", commentId).eq("post_id", postId).limit(1);
    if (!courante()) return null;
    if (error) { try { diagLog("commentaire_lecture : " + (error.code || error.message)); } catch (_e) {} return null; }
    const r = (data || [])[0];
    if (!r) return false;
    const profs = await _resolveProfilesByIds([r.author_id], courante);
    if (!courante()) return null;
    const p = profs[r.author_id] || {};
    return { id: r.id, authorId: r.author_id, authorName: p.username || "Passionné", authorEmoji: p.emoji || "✨",
      content: r.content, text: r.content || "", createdAt: supaTs(r.created_at), fromSupabase: true };
  } catch (e) {
    try { diagLog("commentaire_lecture : " + (e && e.message)); } catch (_e) {}
    return null;
  }
}
// Applique les interactions chargées sur les objets commentaires d'un fil.
// `post` : une publication, ou `{ id: <identifiant du fil>, comments }` — l'`id`
// est le FIL. `opts.epingle === false` : ne pas relire l'épingle du fil (une page
// « précédents », l'épinglé chargé à part, le panneau d'une bobine, une activité
// rechargée par le temps réel : elle vient d'être lue, ou le direct la tient).
async function hydrateCommentInteractions(post, opts) {
  // #11 épingle (RV-38) : un état du FIL, lu au niveau du fil, EN PARALLÈLE des
  // interactions. Ni l'une ni l'autre n'attend (contre-revue du delta, P3-A : les
  // « j'aime » attendaient la chaîne de l'épingle) ; l'épingle ne s'APPLIQUE
  // qu'après les interactions (P2-A : repeinte avant elles, la discussion qu'une
  // page venait de reconstruire montrait « 🤍 0 »), et ne repeint que si elle change.
  var finInteractions = null;
  var lues = false;
  try {
    if (!post || !Array.isArray(post.comments) || !post.comments.length) return false;
    const courante = _ciGardeLecture();
    var ids = post.comments.map(function(c){ return c.id; });
    if (post.id && !(opts && opts.epingle === false) && typeof _lireEpingleFil === "function") {
      var apresInteractions = new Promise(function (r) { finInteractions = r; });
      _lireEpingleFil(post.id, apresInteractions);
    }
    var map = await supaLoadCommentInteractions(ids);
    if (!courante()) return false;
    // Rendu à l'appelant (2026-11-09) : `true` seulement si les interactions ont
    // été LUES — une relecture qui échoue garde ce qu'elle avait
    // (`_relireDiscussionPublication`, app-04). Les autres appelants l'ignorent.
    lues = !!map;
    if (map) {
      post.comments.forEach(function(c){
        var info = map[c.id]; if (!info) return;
        c.likes = info.likes || 0;
        c.likedBy = info.likedBy || [];
        // Réponses serveur (texte + emoji_reaction + gif_reaction) — source de vérité.
        c.replies = (info.replies || []).slice();
      });
    }
    // 2e passe : réactions emoji portées sur les RÉPONSES (comment_interactions dont
    // comment_id = id d'une réponse, ex. « srep_… » déterministe). Les réponses sont
    // reconstruites ci-dessus avec des ids stables → on peut leur rattacher leurs
    // propres réactions, agrégées ensuite dans la pastille « 😍 N » de la réponse.
    var replyIds = [];
    post.comments.forEach(function(c){ (c.replies || []).forEach(function(r){ if (r && r.id) replyIds.push(r.id); }); });
    if (replyIds.length) {
      var rmap = await supaLoadCommentInteractions(replyIds);
      if (!courante()) return false;
      if (rmap) post.comments.forEach(function(c){
        (c.replies || []).forEach(function(r){
          var ri = rmap[r.id]; if (!ri) return;
          r.likes = ri.likes || 0;
          r.likedBy = ri.likedBy || [];
          r.replies = (ri.replies || []).slice();
        });
      });
    }
  } catch(e) {
    // Une exception ici (une fonction absente comprise) était indiscernable de
    // « rien à appliquer » (règle du catch large).
    try { diagLog("ci_hydrate : " + (e && e.message)); } catch (_e) {}
  } finally {
    // Les interactions sont appliquées (ou ont échoué) : l'épingle peut l'être.
    if (finInteractions) finInteractions();
  }
  return lues;
}

// Résout des profils (username/emoji/color) par ids en UNE requête, SANS embed
// PostgREST. Les tables post_comments / stories / events n'ont pas de FK
// `author_id → profiles` en prod → l'embed `profiles(...)` y renvoie 400 et la
// requête échoue (constaté le 2026-06-17 : commentaires des autres invisibles,
// 400 au boot). Retourne { [id]: {id,username,emoji,color} }.
async function _resolveProfilesByIds(ids, lectureValide) {
  const out = {};
  if (lectureValide && !lectureValide()) return out;
  const uniq = [...new Set((ids || []).filter(Boolean))];
  if (!uniq.length) return out;
  const owner = typeof MY_UID !== "undefined" ? MY_UID : null;
  const generation = typeof _profileCacheGeneration !== "undefined" ? _profileCacheGeneration : 0;
  const manque = uniq.filter(function (id) {
    const cache = typeof _profileCache !== "undefined" ? _profileCache.get(id) : null;
    if (!cache || cache.resolvedOwner !== owner || !cache.resolvedAt || Date.now() - cache.resolvedAt >= 2 * 60 * 1000) return true;
    out[id] = { id, username: cache.username, emoji: cache.emoji, color: cache.color, avatar_url: cache.photoUrl,
      passion_id: cache.passion_id, passions: cache.passions, bio: cache.bio };
    return false;
  });
  if (!manque.length) return out;
  try {
    // `passions` (jsonb) est demandé pour l'identité partagée (§2) : le pseudo
    // s'accompagne partout des passions du compte, et ce résolveur est le point
    // de passage commun des commentaires, stories et événements.
    const { data, error } = await supa.from("profiles").select("id,username,emoji,color,avatar_url,passion_id,passions,bio").in("id", manque);
    if ((lectureValide && !lectureValide()) || owner !== (typeof MY_UID !== "undefined" ? MY_UID : null)
        || generation !== (typeof _profileCacheGeneration !== "undefined" ? _profileCacheGeneration : 0)) return {};
    if (error) { diagLog("profils_resolution: " + error.message); return out; }
    (data || []).forEach(p => { out[p.id] = p; try { cacheRemoteProfile(p); } catch(e) {} });
  } catch(e) { try { diagLog("profils_resolution: " + (e && e.message)); } catch (_) {} }
  return out;
}

// Une PAGE de commentaires d'une publication, les plus récents d'abord (le fil
// de discussion s'affiche récent → ancien). Avant le 2026-09-21, l'ouverture
// d'une discussion téléchargeait TOUS ses commentaires, sans borne : le coût
// d'ouvrir une publication très commentée grandissait avec son succès. La page
// fait `COMMENTAIRES_PAGE` lignes ; `opts.avant` (curseur `{ created_at, id }`
// de la ligne la plus ancienne déjà chargée) rend la page précédente. Le tableau
// rendu porte `suite` : le curseur à passer pour continuer, ou `null` quand
// tout est chargé. Rend `null` sur une erreur (l'appelant garde alors sa liste
// locale ; une réponse vide légitime est `[]`).
// Le curseur est `(created_at, id)`, même ordre que la requête : deux
// commentaires à la même seconde ne font ni trou ni doublon.
const COMMENTAIRES_PAGE = 30;
async function supaLoadComments(postId, opts) {
  opts = opts || {};
  const limite = Number.isSafeInteger(opts.limite) && opts.limite > 0 ? opts.limite : COMMENTAIRES_PAGE;
  try {
    let q = supa.from("post_comments")
      .select("id, post_id, author_id, content, created_at")
      .eq("post_id", postId);
    if (opts.avant && opts.avant.created_at && opts.avant.id) {
      const date = JSON.stringify(opts.avant.created_at), id = JSON.stringify(opts.avant.id);
      q = q.or("created_at.lt." + date + ",and(created_at.eq." + date + ",id.lt." + id + ")");
    }
    // `limite + 1` lignes demandées, `limite` gardées : la (limite+1)ᵉ prouve
    // qu'il reste une page — sinon un total multiple de 30 affichait un bouton
    // « précédents » qui ne chargeait rien.
    const { data, error } = await q.order("created_at", { ascending: false }).order("id", { ascending: false }).limit(limite + 1);
    if (error) { console.warn("supaLoadComments:", error.message); return null; }
    const encore = (data || []).length > limite;
    const rows = (data || []).slice(0, limite);
    const profs = await _resolveProfilesByIds(rows.map(r => r.author_id));
    const liste = rows.map(r => {
      const p = profs[r.author_id] || {};
      return {
        id: r.id, authorId: r.author_id,
        authorName: p.username || "Passionné",
        authorEmoji: p.emoji || "✨",
        content: r.content,
        createdAt: supaTs(r.created_at),
        fromSupabase: true,
      };
    });
    const derniere = rows[rows.length - 1];
    liste.suite = encore && derniere && derniere.created_at
      ? { created_at: derniere.created_at, id: derniere.id } : null;
    return liste;
  } catch(e) { return null; }
}

// ---- STORIES ----
// ⚠️ UNE MISE À JOUR ATTEND CET ENVOI (pwa-detect.js) : `seed` n'est jamais écrit
// (`_leanState`), une story en cours n'existe qu'en mémoire, même sans média.
async function supaPublishStory(story) {
  const fin = _envoiCommence();
  try { return await _envoyerStory(story); }
  finally { fin(); }
}
async function _envoyerStory(story) {
  var _pmpCompte=passioMediaProteges.capture();
  if(!story.id)story.id="story_"+uid();
  // Upload média + insert = plusieurs requêtes → confirmation explicite, comme
  // pour la publication (l'auto-tag réseau désignerait l'upload, pas le résultat).
  var _cid = null;
  try { if (window.tel && tel.flowStart) _cid = tel.flowStart("publish_story", { postId: story && story.id }); } catch (e) {}
  try {
    await supaEnsureProfileExists();
    if(!passioMediaProteges.courant(_pmpCompte)||!_pmpCompte.uid)return false;
    const mediaProtege=await passioMediaProteges.envoyer("stories",story);
    var mediaUrl=mediaProtege?mediaProtege.reference:null,mediaType=story.mediaType||null;
    if(!passioMediaProteges.courant(_pmpCompte))return false;
    const payload={
      id: story.id, author_id: _pmpCompte.uid,
      // Politique FACULTATIVE (ADR-010) : une story éphémère vaut d'être
      // publiée même sans classement — le refuser pour ça la ferait disparaître.
      passion_id: optionalCanonicalPassion(story.passion),
      content: story.text || story.content || "",
      emoji: story.emoji || "✨",
      media_url: mediaUrl,
      media_type: mediaType,
      overlays: (story.overlays && story.overlays.length) ? story.overlays : null,
      created_at: new Date().toISOString(),
    };
    // « Amis proches » : la colonne n'est envoyée QUE pour cette audience (un
    // serveur sans la migration refuse alors la story — jamais publiée pour tous).
    if (story.audience === "proches") payload.audience = "proches";
    const res=await passioMediaProteges.avecSession(async function(c){return supa.from("stories").insert(payload).select("id,author_id,media_url").abortSignal(c.signal);});
    if(!passioMediaProteges.courant(_pmpCompte))return false;
    // Le SDK ne lève pas sur refus RLS : sans lire res.error, une story rejetée
    // restait « publiée » côté auteur et invisible pour tout le monde.
    if(res.error&&res.error.code!=="23505")_writeVerdict(res,{label:"publication de story"});
    const ok=await passioMediaProteges.verifierParent("stories",payload,res);
    if(ok){passioMediaProteges.appliquerEnvoi(story,mediaProtege);saveState();renderStories();}
    // Les objets prives non lies et leur provision attendent la collecte revue ; aucun DELETE public par URL.
    try { window.tel && tel.settle(_cid, "saved", ok, res && res.error); } catch (e) {}
    return ok;
  } catch(e) { console.warn("publication de story :", e && e.message); try { window.tel && tel.settle(_cid, "saved", false, e); } catch (_) {} return false; }
}

let _lectureBandeauStories = 0;
async function rafraichirBandeauStories() {
  const lecture = ++_lectureBandeauStories;
  const lecteur = MY_UID;
  const generation = _profileCacheGeneration;
  const stories = await supaLoadStories({ propagerErreur: true });
  if (lecture !== _lectureBandeauStories || lecteur !== MY_UID || generation !== _profileCacheGeneration) return;
  const actuelles = state.seed.stories || [];
  // Le mode découverte garde ses exemples tant qu'aucune story distante n'est arrivée.
  if (!stories.length && !_compteAuthReel() && !actuelles.some(s => s.fromSupabase)) return;
  const ids = new Set(stories.map(s => s.id));
  // L'envoi optimiste peut encore être en cours lorsque la lecture revient.
  const locales = actuelles.filter(s => !s.fromSupabase && s.authorId === _myStoryAuthorId()
    && s.createdAt > Date.now() - 24 * 3600000 && !ids.has(s.id));
  state.seed.stories = locales.concat(stories);
  renderStories();
}

async function supaLoadStories(options = {}) {
  try {
    const since = new Date(Date.now() - 24*3600*1000).toISOString();
    const { data, error } = await supa.from("stories").select("*").gte("created_at", since).order("created_at", { ascending: false }).limit(30);
    if (error) throw error;
    const rows = data || [];
    const profs = await _resolveProfilesByIds(rows.map(r => r.author_id));
    return rows.map(r => { const p = profs[r.author_id] || {}; return { id: r.id, authorId: r.author_id, authorName: p.username || "Passionné", authorEmoji: p.emoji || "✨", authorColor: p.color || "#8b5cf6", passion: r.passion_id, content: r.content || "", text: r.content || "", emoji: r.emoji || "✨", media: r.media_url || null, mediaType: r.media_type || null, overlays: r.overlays || null, audience: r.audience === "proches" ? "proches" : "tous", createdAt: supaTs(r.created_at), fromSupabase: true }; });
  } catch(e) {
    if (options.propagerErreur) throw e;
    console.warn("supaLoadStories:", e && e.message);
    return [];
  }
}

