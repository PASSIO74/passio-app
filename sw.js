// Version du cache. En PROD, scripts/build.js réécrit cette ligne avec le buildId
// (HTML et scripts inlinés, les 9 scripts app/, CSS) → réinstallation auto du SW à
// chaque vraie modif (plus de bump manuel). En DEV (sw.js servi tel quel, sans
// build), Date.now() suffit.
const CACHE = "passio-v" + Date.now();

// Les fichiers VERSIONNÉS de CETTE version (2026-11-09) : les 9 scripts du bloc app
// et la feuille de style. En PROD, scripts/build.js réécrit cette ligne avec leurs
// adresses (`./app/<nom>.js?v=<hash>`, `./styles.css?v=<hash>`), comme CACHE.
// En DEV (sw.js servi tel quel), aucune : les js/app-*.js partent au réseau.
const FICHIERS_VERSION = [];

// Un fichier VERSIONNÉ : son adresse porte l'empreinte de son contenu (scripts/build.js :
// `app/<nom>.js?v=<hash>`, `styles.css?v=<hash>`) — il ne change jamais sous elle.
function estVersionne(url) {
  if (!url.search && /\/vues\/agenda-[0-9a-f]{10}\.js$/.test(url.pathname)) return true;
  return /^\?v=[0-9a-f]{6,40}$/.test(url.search) && /\.(js|css)$/.test(url.pathname);
}
// Ce qu'on accepte d'en garder sans jamais le revalider : une réponse complète du
// site, du type attendu. Une page de portail captif (200, text/html) n'est pas un script.
function contenuVersionne(url, res) {
  if (!res || !res.ok || res.type !== "basic") return false;
  const type = String(res.headers.get("Content-Type") || "");
  return url.pathname.endsWith(".css") ? /text\/css/i.test(type) : /javascript|ecmascript/i.test(type);
}

// Le SDK est attendu par boot(). Son adresse porte la version du fournisseur,
// sans l'empreinte ?v= des scripts app/. Le chargeur et son préchargement
// restent seuls à déclencher le premier transfert, après le verrou d'accès.
// À chaque changement du SDK, aligner ces deux valeurs sur js/supabase-loader.js
// et les octets livrés. tests/unit/sdk-cache.test.mjs contrôle les deux.
const SDK_CHEMIN = "/js/vendor/supabase-js-2.116.0.js";
const SDK_SHA256 = "84ee9bf45695c1dd3ba1595b6bcfb0f09672434631351ffc8ebe9140545d5ff6";

// L'ancien worker rangeait tout 200, même une page HTML. Vérifier également
// les copies locales et celles héritées du worker précédent.
async function sdkVerifie(reponse) {
  try {
    if (!reponse || reponse.status !== 200 || reponse.redirected || reponse.type !== "basic" ||
        reponse.url !== self.location.origin + SDK_CHEMIN ||
        !/^(?:text|application)\/(?:java|ecma)script(?:\s*;|$)/i.test(reponse.headers.get("Content-Type") || "")) return null;
    const somme = await crypto.subtle.digest("SHA-256", await reponse.clone().arrayBuffer());
    const empreinte = Array.from(new Uint8Array(somme), n => n.toString(16).padStart(2, "0")).join("");
    return empreinte === SDK_SHA256 ? reponse : null;
  } catch { return null; }
}

async function servirSdk(e) {
  const requete = e.request;
  const copie = await caches.match(requete).then(sdkVerifie).catch(() => null);
  if (copie && requete.cache !== "reload") return copie;
  // Saisir le cache AVANT le réseau. Si un déploiement l'efface pendant le
  // transfert, le retour de cet ancien worker ne le rouvrira pas à son nom.
  const cible = caches.open(CACHE).catch(() => null);
  try {
    // Un 200 périmé peut rester dans le cache HTTP, distinct de Cache Storage.
    // Contourner ce cache une seule fois. Une demande déjà forcée se suffit.
    let res;
    for (let essai = requete.cache === "reload" ? 1 : 0; essai <= 1; essai++) {
      const recu = essai ? await fetch(requete, { cache: "reload" }) : await fetch(requete);
      if (!recu.ok) return copie && recu.status >= 500 ? copie : recu;
      res = await sdkVerifie(recu);
      if (res) break;
    }
    if (!res) return copie || new Response("", { status: 502 });
    // Garder le worker vivant pour l'écriture sans faire attendre boot().
    // Un refus de stockage ne prive pas la page des octets vérifiés.
    const aGarder = res.clone();
    e.waitUntil(cible.then(c => c && c.put(requete, aGarder)).catch(() => {}));
    return res;
  } catch { return copie || new Response("", { status: 503 }); }
}

// Répond au message SKIP_WAITING
self.addEventListener("message", e => {
  if (e.data && e.data.type === "SKIP_WAITING") e.waitUntil(self.skipWaiting());
});

// Installation : pré-cache les fichiers essentiels pour un vrai fonctionnement offline
self.addEventListener("install", e => {
  let incomplete = false, anciens = [];
  e.waitUntil(
    caches.keys().then(noms => { anciens = noms; return caches.open(CACHE); }).then(c =>
      // Chaque fichier est ajouté individuellement : un échec n'empêche pas les autres.
      // ⚠️ SAUF LA PAGE ET LES FICHIERS DE LA VERSION (2026-12-27) : `activate` efface
      // l'ancien cache. Une installation coupée en route (Android ferme le réseau d'une
      // appli quittée) laissait le téléphone SANS AUCUNE copie, donc bloqué au lancement
      // suivant sur un réseau lent. Elle échoue maintenant en entier : l'ancienne version
      // reste, et le navigateur réessaie à la prochaine vérification.
      Promise.allSettled([
        ...[
          "./index.html",
          // La page compilée utilise la feuille versionnée, déjà mise en
          // cache ci-dessous. Seule la page source utilise l'adresse nue.
          ...(FICHIERS_VERSION.some(url => url.startsWith("./styles.css?v=")) ? [] : ["./styles.css"]),
          "./manifest.json",
          "./icon-192.png",
          "./icon-512.png",
        ].map(url => c.add(url).catch(() => { if (url === "./index.html") incomplete = true; })),
        // ⚠️ LES FICHIERS DE LA VERSION, ET D'ABORD CEUX QU'ON A DÉJÀ (2026-11-09).
        // L'activation VIDE l'ancien cache : sans ceci, chaque script repartait au
        // réseau au premier chargement qui suit une mise à jour — sauf à le trouver
        // dans le cache HTTP du navigateur, que le `fetch` d'un worker WebKit ne
        // voit pas (mesuré sous WebKit : les 9 retéléchargés pour UN fichier
        // modifié ; la feuille de style, à chaque version). Un fichier inchangé
        // garde son adresse : on le recopie de l'ancien cache, encore là pendant
        // l'installation ; seuls les fichiers modifiés partent sur le réseau, une
        // fois, ici. Ce qu'on recopie est revérifié comme ce qui arrive du réseau
        // (`contenuVersionne`) : un worker d'avant ce lot rangeait `styles.css?v=`
        // sur un simple `ok`. Verrou :
        // tests/e2e/app-scripts-par-fichier.spec.js ④ (Chromium et WebKit).
        // Transférer uniquement une copie existante. Aucune requête au SDK
        // à l'installation, même sur une page verrouillée.
        caches.match(SDK_CHEMIN).then(sdkVerifie).then(r => r && c.put(SDK_CHEMIN, r)),
        ...FICHIERS_VERSION.map(adresse => {
          const u = new URL(adresse, self.location.href);
          return caches.match(adresse)
            .then(r => (contenuVersionne(u, r) ? r : fetch(adresse).then(res => (contenuVersionne(u, res) ? res : null))))
            .then(r => (r ? c.put(adresse, r) : Promise.reject(new Error("absent"))))
            .catch(() => { incomplete = true; });
        }),
      ])
    ).then(() => {
      // Première installation : aucune ancienne version à perdre, on garde ce qu'on a eu.
      if (!incomplete || !anciens.some(k => k !== CACHE && k.startsWith("passio-v"))) return;
      // Un worker modifié seul garde le nom de cache de la version active : ne pas l'effacer.
      return (anciens.includes(CACHE) ? Promise.resolve() : caches.delete(CACHE)).then(() => { throw new Error("installation incomplète"); });
    }).then(()=>pmpSwPrevenirInstallation()).then(()=>self.skipWaiting())
  );
});

// Activation : supprime tous les anciens caches et prend le contrôle
self.addEventListener("activate", e => {
  e.waitUntil(
    caches.keys()
      .then(keys => {
        // ⚠️ UNE PREMIÈRE INSTALLATION N'EST PAS UNE MISE À JOUR (UXO-11, 2026-11-04).
        // `activate` se déclenche aussi sur un appareil vierge : annoncer
        // SW_UPDATED à chaque fois faisait écrire « Mise à jour disponible —
        // recharge pour l'appliquer » (app-09) sur le tout premier écran d'un
        // nouveau visiteur, qui n'avait rien à mettre à jour.
        // La preuve qu'une version précédente a tourné ici, c'est son cache :
        // durable, contrairement à une variable posée dans `install` (le
        // navigateur peut arrêter le worker entre les deux événements). Le préfixe
        // compte : le centre de pilotage (`passio-pilotage-*`, même origine) n'est
        // pas une version de l'application.
        // ⚠️ LA GARDE EST ICI, PAS DANS LA PAGE. Une page ouverte sans contrôleur
        // qui reçoit un VRAI déploiement ne recharge pas toute seule
        // (`hadController`, pwa-detect.js) : pour elle, ce message est la seule
        // façon de l'apprendre. Le filtrer côté page la laisserait sur l'ancienne
        // version, en silence.
        const versionPrecedente = keys.some(k => k !== CACHE && k.startsWith("passio-v"));
        return Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))
          .then(() => self.clients.claim()) // Prend le contrôle immédiatement
          .then(() => {
            if (!versionPrecedente) return;
            // Notifie tous les onglets ouverts de recharger
            return self.clients.matchAll({ includeUncontrolled: true }).then(clients => {
              clients.forEach(client => client.postMessage({ type: "SW_UPDATED" }));
            });
          });
      })
  );
});

// ════════════════════════════════════════════════════════════════════════
// WEB PUSH — appels entrants même app fermée
// ════════════════════════════════════════════════════════════════════════
// Identifiant d'activité admis dans une URL ouverte par une notification
// (même forme que le routeur `#irl-event-` d'app-07 et que _shared/rappels.js).
const ID_ACTIVITE_RE = /^[\w-]{1,64}$/;

// Accusé de réception (2026-11-06, supabase/functions/_shared/reception.js) :
// APRÈS l'affichage, un dépôt SANS CONTENU — { pid, genre } — dans
// telemetry_events, à l'adresse que porte la notification (URL du projet et clé
// anon, publique). Le pid est aléatoire et ne voyage que dans la notification :
// le serveur ne compte que les pid qu'il a envoyés. L'affichage ne dépend JAMAIS
// de l'accusé, et une adresse qui n'a pas sa forme n'est jamais appelée.
// Genres accusés : `pilotage`, `rappel`, `appel` (2026-11-07, un appel sur dix
// en porte un : supabase/functions/_shared/appels.js) et `notif` (même jour, une
// notification sociale sur vingt).
const RE_PID_PUSH = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const RE_BASE_ACCUSE = /^https:\/\/[a-z0-9]{20}\.supabase\.co$/;
// La clé : l'ancienne anon (un JWT) ou la nouvelle, publiable (2026-11-07). La
// publiable ne part QU'EN `apikey` : en Bearer, la plateforme la lit comme un JWT
// et refuse la requête (« Invalid JWT »).
const RE_CLE_ACCUSE = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;
const RE_PUBLIABLE_ACCUSE = /^sb_publishable_[A-Za-z0-9_-]{8,200}$/;
function accuser(data, genre) {
  try {
    const a = data && data.ack;
    if (!data || !RE_PID_PUSH.test(String(data.pid || "")) || !a || typeof a !== "object") return Promise.resolve();
    const u = String(a.u || ""), k = String(a.k || "");
    const publiable = RE_PUBLIABLE_ACCUSE.test(k);
    if (!RE_BASE_ACCUSE.test(u) || !(RE_CLE_ACCUSE.test(k) || publiable) || k.length >= 2000) return Promise.resolve();
    const octets = new Uint8Array(8);
    crypto.getRandomValues(octets);
    const corps = [{
      event_id: Array.from(octets, (o) => o.toString(16).padStart(2, "0")).join(""),
      client_ts: new Date().toISOString(), type: "push", action: "recu", status: "ok",
      meta: { pid: data.pid, genre: String(genre || "").slice(0, 16) },
    }];
    const envoyer = () => fetch(u + "/rest/v1/telemetry_events", {
      method: "POST",
      headers: publiable ? { "Content-Type": "application/json", apikey: k, Prefer: "return=minimal" }
        : { "Content-Type": "application/json", apikey: k, Authorization: "Bearer " + k, Prefer: "return=minimal" },
      body: JSON.stringify(corps),
    });
    // Un refus de débit (429 : le réservoir des envois anonymes est commun) ou une
    // coupure : UN second essai après 5 s, jamais plus — l'événement push ne vit
    // que le temps de son waitUntil.
    const pause = (ms) => new Promise((r) => setTimeout(r, ms));
    return envoyer()
      .then((r) => (r && r.status === 429 ? pause(5000).then(envoyer) : r), () => pause(5000).then(envoyer))
      .then(() => {}, () => {});
  } catch (_e) { return Promise.resolve(); }
}

// Réception d'une push : affiche une notification « Appel entrant » persistante
// avec un bouton Répondre. Le tap ouvre l'app sur l'écran d'appel.
self.addEventListener("push", e => {
  let data = {};
  try { data = e.data ? e.data.json() : {}; } catch (_e) { data = {}; }

  // Alerte du PILOTAGE (fonction `pilotage`, veille pg_cron) : le tap ouvre
  // /pilotage/, jamais l'app. Texte borné : il vient du serveur, mais une
  // notification n'a rien à faire d'un paragraphe.
  if (data.type === "pilotage") {
    const titre = String(data.titre || "PASSIO Pilotage").slice(0, 80);
    e.waitUntil(self.registration.showNotification(titre, {
      body: String(data.texte || "").slice(0, 160),
      tag: "passio-pilotage",
      renotify: true,
      icon: "./pilotage/icons/pilot-192.png",
      badge: "./icon-192.png",
      data: { url: "./pilotage/" },
    }).then(() => accuser(data, "pilotage")));
    return;
  }

  // Rappel d'activité (veille pg_cron → fonction `pilotage`, _shared/rappels.js,
  // 2026-10-05) — app fermée. Le tap ouvre l'activité. L'identifiant entre dans
  // une URL : il est revérifié ici, quoi que le serveur ait vérifié. Une même
  // activité garde UNE notification (tag) : le rappel de H-2 remplace la veille.
  if (data.type === "rappel") {
    const id = ID_ACTIVITE_RE.test(String(data.eventId || "")) ? String(data.eventId) : "";
    e.waitUntil(self.registration.showNotification("⏰ " + String(data.titre || "Ton activité").slice(0, 70), {
      body: String(data.texte || "").slice(0, 160),
      tag: "passio-rappel-" + (id || "activite"),
      renotify: true,
      icon: "./icon-192.png",
      badge: "./icon-192.png",
      data: { url: id ? "./#irl-event-" + id : "./" },
    }).then(() => accuser(data, "rappel")));
    return;
  }

  // Notif sociale (follow, commentaire, message…) — app fermée ou en arrière-plan.
  // L'accusé APRÈS l'affichage (2026-11-07) : une notification sur vingt, tirée par
  // `notify-call`, porte un pid ; sans pid, rien ne part. Ni le texte, ni le genre,
  // ni l'emoji n'entrent dans l'accusé, et le tap n'en sait rien.
  if (data.type === "notif") {
    // Un appareil resté sur une ancienne version peut encore envoyer ces alertes.
    if (data.kind === "like" || data.kind === "reaction") return;
    const confirmation = data.kind === "event_accepted" && /^[\w-]{1,100}$/.test(data.eventId || "")
      && /^n_pi_confirmation_[0-9a-f-]{36}$/.test(data.decisionId || "");
    const opts = {
      body: data.text || "Nouvelle notification",
      tag: confirmation ? "passio-confirmation-" + data.decisionId : "passio-notif-" + (data.kind || "notif"),
      renotify: !confirmation,
      icon: "./icon-192.png",
      badge: "./icon-192.png",
      // 2026-11-28 : toute push d'ACTIVITÉ porte son identifiant (`notify-call`,
      // `activiteDePush`) et ouvre l'activité ; sans identifiant valide, l'accueil.
      data: { url: (confirmation || (/^event_/.test(data.kind || "") && /^[\w-]{1,100}$/.test(data.eventId || "")))
        ? "./#irl-event-" + data.eventId : "./" },
    };
    e.waitUntil(self.registration.showNotification((data.emoji || "🔔") + " PASSIO", opts).then(() => accuser(data, "notif")));
    return;
  }

  if (data.type !== "call") return;
  const title = (data.emoji || "📞") + " " + (data.name || "Quelqu'un") + " t'appelle";
  const opts = {
    body: data.kind === "video" ? "Appel vidéo entrant — touche pour répondre" : "Appel entrant — touche pour répondre",
    tag: "passio-call-" + (data.callId || ""),
    renotify: true,
    requireInteraction: true,
    vibrate: [200, 100, 200, 100, 200],
    icon: "./icon-192.png",
    badge: "./icon-192.png",
    data: { callId: data.callId, from: data.from, kind: data.kind, name: data.name, emoji: data.emoji },
    actions: [
      { action: "answer", title: "✅ Répondre" },
      { action: "decline", title: "📵 Refuser" },
    ],
  };
  // L'accusé APRÈS l'affichage (2026-11-07) : un appel tiré au sort par
  // `notify-call` porte un pid ; sans pid, rien ne part. L'interface d'appel
  // (titre, boutons, `data` du tap) n'en sait rien.
  e.waitUntil(self.registration.showNotification(title, opts).then(() => accuser(data, "appel")));
});

// Tap sur la notification (ou un de ses boutons) → ouvre/focus l'app avec les
// paramètres d'appel dans l'URL. La page lit ?call=… au boot et ouvre l'écran
// d'appel entrant (réponse explicite par l'utilisateur).
self.addEventListener("notificationclick", e => {
  e.notification.close();
  if (e.action === "decline") return;

  // Alerte du pilotage → ouvrir le pilotage (onglet existant s'il y en a un).
  if (e.notification.tag === "passio-pilotage") {
    e.waitUntil(
      self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(clients => {
        for (const c of clients) { if (c.url && c.url.indexOf("/pilotage/") >= 0 && "focus" in c) return c.focus(); }
        if (self.clients.openWindow) return self.clients.openWindow("./pilotage/");
      })
    );
    return;
  }

  // Notif sociale → ouvrir/focuser l'app (pas de paramètres d'appel). Une notif
  // d'ACTIVITÉ porte sa destination (2026-11-28) : elle passe à la branche `data.url`.
  const versActivite = /^\.\/#irl-event-[\w-]{1,100}$/.test(String((e.notification.data || {}).url || ""));
  if (e.notification.tag && e.notification.tag.startsWith("passio-notif-") && !versActivite) {
    e.waitUntil(
      self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(clients => {
        for (const c of clients) { if ("focus" in c) return c.focus(); }
        if (self.clients.openWindow) return self.clients.openWindow("./");
      })
    );
    return;
  }

  // Notification qui porte sa DESTINATION (`data.url`) : rappel d'activité, et
  // le digest « ça se passe près de toi » (app-07, `tag: "irl-digest"`) — qui,
  // faute de cette branche, tombait dans le traitement d'un APPEL ci-dessous et
  // ouvrait l'accueil avec un `?call=` vide au lieu de l'activité. Seules deux
  // formes sont admises (l'accueil, ou une activité) : rien d'autre n'est ouvert.
  const d = e.notification.data || {};
  if (typeof d.url === "string" && !d.callId) {
    const m = /^\.\/#irl-event-([\w-]{1,100})$/.exec(d.url);
    const id = m ? m[1] : "";
    e.waitUntil(
      self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(clients => {
        for (const c of clients) {
          if ("focus" in c) {
            // App ouverte : elle ouvre l'activité elle-même (même routeur qu'un lien).
            if (id) c.postMessage({ type: "OUVRIR_ACTIVITE", id });
            return c.focus();
          }
        }
        if (self.clients.openWindow) return self.clients.openWindow(id ? "./#irl-event-" + id : "./");
      })
    );
    return;
  }

  const qs = "?call=" + encodeURIComponent(d.callId || "") +
             "&from=" + encodeURIComponent(d.from || "") +
             "&kind=" + encodeURIComponent(d.kind || "voice") +
             "&cname=" + encodeURIComponent(d.name || "") +
             "&cemoji=" + encodeURIComponent(d.emoji || "");
  const target = "./" + qs;
  e.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(clients => {
      for (const c of clients) {
        if ("focus" in c) {
          // App déjà ouverte : on la focus et on lui transmet l'appel via message.
          c.postMessage({ type: "INCOMING_CALL", call: d });
          return c.focus();
        }
      }
      // App fermée : on l'ouvre sur l'URL qui déclenche l'écran d'appel.
      if (self.clients.openWindow) return self.clients.openWindow(target);
    })
  );
});

// ── Revalidation de la page (2026-11-09) ─────────────────────────────────────
// Au-delà de cet âge, la copie gardée n'est plus revalidée : la page repart
// entière. ⚠️ UN 304 N'APPORTE PAS LES EN-TÊTES DE SÉCURITÉ (mesuré sur Netlify :
// ni CSP ni Permissions-Policy dans le 304) — une copie servie sur 304 garde ceux
// de son propre téléchargement. Une CSP modifiée sans que la page change
// s'applique donc au plus tard au bout de ce délai, jamais « jamais ».
const PAGE_REVALIDATION_MAX_MS = 24 * 3600 * 1000;

// La copie gardée de la page : celle de l'adresse, sinon celle pré-cachée à
// l'installation. Ne rejette jamais (Safari, navigation privée : `caches.match`
// peut rejeter) — rend null. Une copie qui ne serait pas la bonne ne coûte rien :
// l'ETag est l'empreinte du CONTENU, Netlify ne répond 304 qu'à l'identique.
function chercherCopiePage(cle) {
  return caches.match(cle)
    .then(c => c || caches.match("./index.html"))
    .then(c => c || null)
    .catch(() => null);
}

// L'ETag à renvoyer en `If-None-Match`, ou null pour tout retélécharger : pas de
// copie, pas d'ETag, pas de date lisible, copie trop ancienne. ⚠️ L'âge se lit en
// VALEUR ABSOLUE : la date est celle du serveur, l'horloge celle du téléphone, et
// un téléphone en retard de quelques secondes rendait un âge négatif — refuser
// le négatif l'aurait privé de toute revalidation, pour toujours.
function etagRevalidable(copie) {
  try {
    if (!copie || copie.status !== 200) return null;
    const etag = copie.headers.get("ETag");
    const date = Date.parse(copie.headers.get("Date") || "");
    if (!etag || !Number.isFinite(date)) return null;
    if (Math.abs(Date.now() - date) > PAGE_REVALIDATION_MAX_MS) return null;
    return etag;
  } catch (e) { return null; }
}

// PRIVATE MEDIA SW v1 : aucun bearer global, aucune decision d'ACL/cache conservee.
async function pmpSwPrevenirInstallation(){
  const clients=await self.clients.matchAll({type:"window",includeUncontrolled:true});
  await Promise.all(clients.filter(client=>{const u=new URL(client.url);return u.origin===self.location.origin&&/^\/(index\.html)?$/.test(u.pathname)&&client.frameType==="top-level";}).map(client=>new Promise(resolve=>{
    const nonce=crypto.randomUUID(),channel=new MessageChannel();let fini=false;
    const fin=()=>{if(fini)return;fini=true;clearTimeout(timer);channel.port1.close();resolve();};
    const timer=setTimeout(fin,750);
    channel.port1.onmessage=event=>{if(event.data&&event.data.type==="PASSIO_PRIVATE_MEDIA_UPDATE_READY"&&event.data.nonce===nonce)fin();};
    try{client.postMessage({type:"PASSIO_PRIVATE_MEDIA_PREPARE_UPDATE",nonce:nonce},[channel.port2]);}catch(_){fin();}
  })));
}
const pmpSwEpochs = new Map();
const pmpSwFlux = new Map();
const pmpSwRoute = /^\/private-media\/(posts|stories)\/[A-Za-z0-9_-]{1,120}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/(original|v720|poster)$/;
const pmpSwHeaders = {"Cache-Control":"private, no-store","CDN-Cache-Control":"no-store","Netlify-CDN-Cache-Control":"no-store","X-Content-Type-Options":"nosniff","Content-Security-Policy":"sandbox; default-src 'none'"};
function pmpSwRefus(status) { return new Response(null,{status:status,headers:pmpSwHeaders}); }
self.addEventListener("message",event=>{
  if(!event.data||event.data.type!=="PASSIO_PRIVATE_MEDIA_INVALIDATE"||!event.source||!event.source.id||!Number.isSafeInteger(event.data.epoch)||event.data.epoch<0)return;
  const id=event.source.id, precedent=pmpSwEpochs.get(id);
  if(precedent!==undefined && event.data.epoch<=precedent)return;
  pmpSwEpochs.set(id,event.data.epoch);
  const flux=pmpSwFlux.get(id);if(flux)flux.forEach(c=>c.abort());
});
async function pmpSwIdentite(clientId,abort) {
  if(!clientId)throw new Error("private_media_client");
  const client=await self.clients.get(clientId);
  if(!client||client.id!==clientId||client.type!=="window"||client.frameType!=="top-level")throw new Error("private_media_client");
  const url=new URL(client.url);
  if(url.origin!==self.location.origin||!/^\/(index\.html)?$/.test(url.pathname))throw new Error("private_media_client");
  const nonce=crypto.randomUUID(), canal=new MessageChannel();
  return new Promise((resolve,reject)=>{
    let ferme=false;
    const fermer=()=>{if(ferme)return;ferme=true;clearTimeout(timer);canal.port1.postMessage({type:"PASSIO_PRIVATE_MEDIA_DONE",nonce:nonce});canal.port1.close();};
    canal.port1.onmessageerror=()=>{abort.abort();fermer();};
    const fin=(err,value)=>{clearTimeout(timer);if(err){canal.port1.close();reject(new Error("private_media_identity"));}else{
      canal.port1.onmessage=e=>{if(e.data&&e.data.type==="PASSIO_PRIVATE_MEDIA_CANCEL"&&e.data.nonce===nonce&&Number.isSafeInteger(e.data.epoch)&&e.data.epoch>=value.epoch){abort.abort();canal.port1.postMessage({type:"PASSIO_PRIVATE_MEDIA_CANCELLED",nonce:nonce});}};
      value.fermer=fermer;resolve(value);
    }};
    const timer=setTimeout(()=>fin(true),1500);
    canal.port1.onmessage=event=>{
      const value=event.data;
      if(!value||value.type!=="PASSIO_PRIVATE_MEDIA_TOKEN_RESULT"||value.nonce!==nonce||!Number.isSafeInteger(value.epoch)||value.epoch<0)return fin(true);
      const precedent=pmpSwEpochs.get(clientId);
      if(precedent!==undefined&&precedent!==value.epoch)return fin(true);
      if(value.mode!=="anon"&&(value.mode!=="user"||typeof value.token!=="string"||value.token.length>8192||!/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(value.token)))return fin(true);
      pmpSwEpochs.set(clientId,value.epoch);fin(false,value);
    };
    try{client.postMessage({type:"PASSIO_PRIVATE_MEDIA_TOKEN",nonce:nonce},[canal.port2]);}catch(_){fin(true);}
  });
}
async function pmpSwRequete(event,url) {
  if(event.request.method!=="HEAD")return pmpSwRefus(405); // Octets exclusivement par POST explicite, hors ancien SW.
  if(url.search||(!pmpSwRoute.test(url.pathname)&&url.pathname!=="/private-media/capabilities"))return pmpSwRefus(404);
  const abort=new AbortController();let flux,amont,reader,identite,interrupteur;
  const clientId=event.clientId;
  const annuler=()=>abort.abort();
  const timeout=setTimeout(annuler,180000);
  event.request.signal.addEventListener("abort",annuler,{once:true});
  const nettoyer=()=>{clearTimeout(timeout);event.request.signal.removeEventListener("abort",annuler);if(interrupteur)abort.signal.removeEventListener("abort",interrupteur);if(identite)identite.fermer();if(flux){flux.delete(abort);if(!flux.size)pmpSwFlux.delete(clientId);}};
  try{
    identite=await pmpSwIdentite(clientId,abort);
    if(event.request.signal.aborted||pmpSwEpochs.get(clientId)!==identite.epoch)throw new Error("private_media_stale");
    flux=pmpSwFlux.get(clientId)||new Set();pmpSwFlux.set(clientId,flux);flux.add(abort);
    const headers=new Headers();if(identite.mode==="user")headers.set("Authorization","Bearer "+identite.token);
    headers.set("X-Passio-Media-Read","1");
    delete identite.token; // Le port de cycle de vie n'a plus de credential ni d'operation de lecture.
    ["Range","If-Range"].forEach(n=>{const v=event.request.headers.get(n);if(v!==null)headers.set(n,v);});
    amont=await fetch(url.href,{method:event.request.method,headers:headers,credentials:"omit",cache:"no-store",redirect:"error",signal:abort.signal});
    if(abort.signal.aborted||pmpSwEpochs.get(clientId)!==identite.epoch)throw new Error("private_media_stale");
    if(!/no-store/i.test(amont.headers.get("Cache-Control")||"")||amont.status===304||amont.status<200||amont.status>=300&&![401,403,404,405,408,416,429,500,502,503].includes(amont.status))throw new Error("private_media_response");
    const responseHeaders=new Headers(pmpSwHeaders);
    ["Content-Type","Content-Length","Content-Range","Accept-Ranges","Cross-Origin-Resource-Policy","Referrer-Policy"].forEach(n=>{const v=amont.headers.get(n);if(v!==null)responseHeaders.set(n,v);});
    if(event.request.method==="HEAD"||!amont.body){await amont.body?.cancel();nettoyer();return new Response(null,{status:amont.status,headers:responseHeaders});}
    reader=amont.body.getReader();
    let termine=false;
    const body=new ReadableStream({
      start(controller){interrupteur=()=>{if(termine)return;termine=true;controller.error(new Error("private_media_stream"));nettoyer();reader.cancel().catch(()=>{});};abort.signal.addEventListener("abort",interrupteur,{once:true});if(abort.signal.aborted)interrupteur();},
      async pull(controller){try{const item=await reader.read();if(termine)return;if(abort.signal.aborted||pmpSwEpochs.get(clientId)!==identite.epoch)throw new Error("private_media_stale");if(item.done){termine=true;nettoyer();controller.close();}else controller.enqueue(item.value);}catch(_){abort.abort();if(!termine)interrupteur();}},
      cancel(){termine=true;abort.abort();nettoyer();reader.cancel().catch(()=>{});}
    });
    return new Response(body,{status:amont.status,headers:responseHeaders});
  }catch(_){abort.abort();nettoyer();if(reader)await reader.cancel().catch(()=>{});else await amont?.body?.cancel().catch(()=>{});return pmpSwRefus(401);}
}
// END PRIVATE MEDIA SW v1

// Fetch : network-first pour index.html, cache-first pour le reste
self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  // Toujours avant les caches et avant le filtre GET : HEAD/Range restent autorises.
  if(url.origin===self.location.origin&&url.pathname.startsWith("/private-media/")){
    if(e.request.method==="POST")return; // Lecture explicite hors de TOUS les workers, anciens compris.
    e.respondWith(pmpSwRequete(e,url));return;
  }
  if (e.request.method !== "GET") return;

  // Ne pas intercepter les appels externes (Supabase, CDN Leaflet, etc.)
  if (url.hostname !== self.location.hostname) return;

  // Les médias passent par /media/* (Edge Function, docs/CDN_MEDIAS.md) : MÊME
  // origine que l'app depuis le 2026-09-11, donc ils tomberaient dans le
  // stale-while-revalidate ci-dessous — chaque vidéo vue (25 Mo) copiée dans
  // le Cache Storage de l'appareil, sans borne, et un média supprimé servi à
  // vie depuis l'appareil (la revalidation reçoit un 404, qui ne remplace
  // rien). Le cache HTTP du navigateur suffit : l'Edge Function pose ses
  // propres en-têtes. On laisse passer, comme les appels externes.
  if (url.pathname.startsWith("/media/")) return;

  // Liens courts de partage (/p/<id>, /u/<id>, /e/<id>, /passion/<id>) : l'Edge Function
  // netlify/edge-functions/apercu.js répond un 302 vers le lien profond. JAMAIS
  // de cache ici : le stale-while-revalidate ci-dessous, s'il gardait un jour une
  // réponse, la resservirait à vie. Réseau seul — et HORS LIGNE, quand la PWA
  // installée capte le lien, on renvoie vers le lien profond que l'app ouvre
  // depuis son repli index.html (même table que la fonction), plutôt que vers la
  // page d'erreur du navigateur.
  if (/^\/(?:[pue]|passion)\//.test(url.pathname)) {
    if (e.request.mode !== "navigate") return;
    const lien = /^\/([pue]|passion)\/([A-Za-z0-9_-]{1,100})\/?$/.exec(url.pathname);
    const hash = lien ? { p: "#post-", u: "#user-", e: "#irl-event-", passion: "#passion-" }[lien[1]] + lien[2] : "";
    // L'invitation (`inv`, un uuid de compte) suit le lien, comme le fait la fonction en ligne.
    // Forme compacte `?s=` (2026-11-14) : les 22 premiers caractères d'un jeton
    // de 22 ou 32 sont l'uuid en base64url (même décodage que la fonction).
    let inv = url.searchParams.get("inv");
    const jeton = url.searchParams.get("s") || "";
    if (!inv && /^[A-Za-z0-9_-]{22}([a-z0-9]{10})?$/.test(jeton)) {
      try {
        const bin = atob(jeton.slice(0, 22).replace(/-/g, "+").replace(/_/g, "/") + "==");
        let h = "";
        for (let i = 0; i < bin.length; i++) h += bin.charCodeAt(i).toString(16).padStart(2, "0");
        inv = h.slice(0, 8) + "-" + h.slice(8, 12) + "-" + h.slice(12, 16) + "-" + h.slice(16, 20) + "-" + h.slice(20);
      } catch (err) { inv = null; }
    }
    const q = inv && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(inv) ? "?inv=" + inv.toLowerCase() : "";
    e.respondWith(fetch(e.request).catch(() => Response.redirect(self.location.origin + "/" + q + hash, 302)));
    return;
  }

  // index.html → toujours réseau d'abord pour avoir la dernière version — mais
  // une requête CONDITIONNELLE (2026-11-09, capacité sans investir).
  //
  // ⚠️ LA PAGE ENTIÈRE (106 Ko compressés) PARTAIT À CHAQUE OUVERTURE. Netlify la
  // sert en `no-store` (`_headers`) et ce worker la redemandait en `no-store` : jamais
  // de 304, alors que Netlify en rend un sur `If-None-Match` (mesuré le 2026-11-09).
  // À 25 000 appareils ouvrant l'app trois fois par jour, ~240 Go/mois — plus que
  // les 100 Go du forfait Netlify à eux seuls, pour une page qui ne change qu'au
  // déploiement. On renvoie donc l'ETag de la copie gardée ici : un 304 (quelques
  // centaines d'octets) fait servir cette copie, un 200 la remplace.
  // Le cache HTTP du navigateur reste en `no-store` : rien n'y est écrit, ni la page
  // ni une adresse portant des jetons de connexion (audit 2026-11-06).
  // `/`, `/index.html` et `/?…` portent le MÊME ETag (mesuré) : la copie pré-cachée
  // à l'installation (`./index.html`) vaut pour la première navigation qui suit un
  // déploiement — sans elle, la page partait deux fois par mise en ligne.
  if (
    url.pathname === "/" ||
    url.pathname.endsWith("/") ||
    url.pathname.endsWith("index.html")
  ) {
    // La clé de cache est l'adresse SANS requête ni fragment (audit 2026-11-06) :
    // une navigation depuis un lien de connexion porte des jetons dans son URL, et
    // `Cache.put` conserverait la requête telle quelle sur l'appareil.
    const cle = new Request(url.origin + url.pathname);
    e.respondWith(
      chercherCopiePage(cle)
        .then(copie => {
          const etag = etagRevalidable(copie);
          // `redirect: "manual"` comme la navigation elle-même : une réponse
          // REDIRIGÉE rendue à une navigation est refusée par le navigateur.
          let requete = etag
            ? new Request(e.request.url, { headers: { "If-None-Match": etag }, cache: "no-store", credentials: "same-origin", redirect: "manual" })
            : e.request;
          // Depuis l'icône Android (/) ou la PWA (/index.html), tant que
          // le réseau ne donne aucun en-tête, même le secours JS de la page
          // ne peut démarrer. Traiter ce silence comme une panne réseau.
          // Laisser davantage de temps sans copie récente revalidable.
          const lancement = e.request.mode === "navigate" && url.origin === self.location.origin &&
            !url.search && (url.pathname === "/" || url.pathname === "/index.html");
          const arret = lancement ? new AbortController() : null;
          if (arret) requete = new Request(requete, { signal: arret.signal });
          const limite = arret && setTimeout(() => arret.abort(), etag ? 1500 : 8000);
          return fetch(requete, { cache: "no-store" }).then(res => {
            if (res && res.status === 304 && copie) return copie;
            // Cloner AVANT que le body soit lu (le clone est asynchrone via
            // caches.open ; res part vers le navigateur en parallèle).
            if (res && res.ok) {
              const copy = res.clone();
              caches.open(CACHE).then(c => c.put(cle, copy)).catch(() => {});
            }
            return res;
          }).finally(() => {
            // Les en-têtes sont arrivés : ne jamais couper le corps du HTML.
            if (arret) clearTimeout(limite);
          });
        })
        // ⚠️ respondWith NE DOIT JAMAIS résoudre sur undefined/null : Safari
        // affiche « Returned response is null » et refuse la page. On garantit
        // donc TOUJOURS une Response réelle en dernier recours.
        // Hors ligne : la copie la plus récente d'abord (celle de l'adresse, gardée
        // au dernier 200), puis celle de l'installation.
        .catch(() =>
          chercherCopiePage(cle)
            .then(cached => cached || caches.match(e.request, { ignoreSearch: true }))
            .then(cached => cached || new Response(
              "<!doctype html><meta charset=utf-8><meta name=viewport content='width=device-width,initial-scale=1'>" +
              "<title>PASSIO</title><body style='font-family:system-ui;margin:0;display:flex;min-height:100vh;align-items:center;justify-content:center;text-align:center;padding:2rem;color:#333'>" +
              "<div><p style='font-size:1.1rem'>Connexion interrompue.</p>" +
              "<p><a href='./' style='color:#7c3aed;font-weight:600'>Recharger PASSIO</a></p></div></body>",
              { status: 200, headers: { "Content-Type": "text/html; charset=utf-8" } }
            ))
            .catch(() => new Response("", { status: 503 }))
        )
    );
    return;
  }

  // GET uniquement (filtré en tête du gestionnaire), sans lecture partielle.
  if (url.origin === self.location.origin && url.pathname === SDK_CHEMIN && !url.search) {
    if (!e.request.headers.has("Range")) e.respondWith(servirSdk(e));
    return;
  }

  // Scripts SANS chaîne de version → réseau d'abord.
  // En prod, les 9 scripts app/ et styles.css portent chacun le hash de LEUR
  // contenu (`app/app-04-comments-shop.js?v=93f3893599`) : l'URL d'un fichier ne
  // change que si lui change. Ils ont leur propre branche, plus bas (le cache
  // d'abord, sans revalidation : `estVersionne`).
  // Sans hash — c'est le cas des js/app-*.js servis tels quels en dev — un cache
  // servi d'abord renverrait indéfiniment l'ANCIEN script au premier chargement, et
  // ne rafraîchirait que pour la fois d'après. Le 2026-08-14, ça a produit trois faux
  // échecs de débogage d'affilée : les correctifs étaient bons, c'est du code
  // périmé qui était testé. Un piège qui coûte des heures et ne se voit pas.
  // ⚠️ La protection de la prod vient donc du HASH, pas de ce worker : si les
  // chaînes `?v=` disparaissaient un jour du build, le mélange de versions
  // reviendrait en silence.
  if (url.pathname.endsWith(".js") && !url.search && !estVersionne(url)) {
    e.respondWith(
      fetch(e.request)
        .then(res => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then(c => c.put(e.request, copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => caches.match(e.request).then(c => c || new Response("", { status: 503 })))
    );
    return;
  }

  // ⚠️ UN FICHIER VERSIONNÉ NE CHANGE JAMAIS SOUS SON ADRESSE (2026-11-09) → le
  // cache d'abord, le réseau seulement s'il manque, et AUCUNE revalidation. Les 9
  // scripts app/ et styles.css portent l'empreinte de leur contenu : une nouvelle
  // version, c'est une nouvelle adresse. Les revalider en arrière-plan (le
  // stale-while-revalidate ci-dessous, leur sort jusque-là) ne pouvait rien
  // apprendre, et coûtait sous WebKit une requête par script à CHAQUE ouverture
  // (mesuré : 9) — le cache HTTP que consulte le `fetch` d'un worker WebKit n'a pas
  // ce que l'installation a rangé. Verrou : tests/e2e/app-scripts-par-fichier.spec.js ④.
  // ⚠️ SEUL CE QUI EST BIEN UN SCRIPT (ou une feuille de style) ENTRE AU CACHE
  // (`contenuVersionne`) : sans revalidation, une page de portail captif (200,
  // text/html) rangée sous l'adresse d'un script y resterait jusqu'à ce que ce
  // fichier change — et l'installation la recopierait de version en version.
  if (estVersionne(url)) {
    // ⚠️ UNE REDEMANDE `cache: "reload"` VA AU RÉSEAU, MÊME QUAND CE CACHE A LE FICHIER
    // (2026-11-10). C'est la reprise du chargeur (scripts/build.js, étape 1) après un
    // script refusé : un retour arrière entre deux versions range l'ANCIEN contenu
    // sous la NOUVELLE adresse (Netlify ignore le `?v=`), et le navigateur le refuse
    // (`integrity`). Servi d'ici, il serait refusé encore, à chaque ouverture, jusqu'à
    // ce que ce fichier change. On redemande donc au réseau (le mode `reload` suit
    // `e.request`, et remplace aussi l'entrée du cache HTTP), on range la réponse si
    // c'est bien un script (`contenuVersionne`), et on ne répond qu'UNE FOIS RANGÉE :
    // le script que la page réinsère aussitôt relit la copie neuve, pas l'ancienne.
    // Sans ce rangement, ⑧ rougit (mutation, deux moteurs). ⚠️ L'ATTENTE NE SE VOIT
    // QUE SOUS CHARGE : au repos, une copie en tâche de fond gagnait toujours la
    // course ; sous WebKit chargé (⑧ ×18 sur trois workers), la page relisait
    // l'ancien script 2 fois sur 18, et il fallait la seconde reprise — avec
    // l'attente, 0 sur 18 (mesuré le 2026-11-10).
    // ⚠️ LA FEUILLE DE STYLE PASSE PAR ICI AUSSI (2026-11-10, la suite) : elle porte à son
    // tour son empreinte, et sa reprise (scripts/build.js, étape 2) redemande son adresse
    // de la même façon avant de poser le <link> qui remplace son secours. Même mesure :
    // sans l'attente, sous charge (⑩ ×9, trois workers), 2 rouges sur 9 sous Chromium et 1
    // sur 9 sous WebKit — la page relisait l'ancienne feuille et gardait son secours sans
    // empreinte ; avec, 0 sur 18 sur chaque moteur.
    // Verrou : tests/e2e/app-scripts-par-fichier.spec.js ⑧ (scripts), ⑩ (feuille).
    if (e.request.cache === "reload") {
      e.respondWith(
        fetch(e.request)
          .then(res => {
            if (!contenuVersionne(url, res)) return res;
            const copy = res.clone();
            return caches.open(CACHE).then(c => c.put(e.request, copy)).then(() => res, () => res);
          })
          .catch(() => new Response("", { status: 503 }))
      );
      return;
    }
    e.respondWith(
      caches.match(e.request)
        .catch(() => null) // Safari, navigation privée : `caches.match` peut rejeter
        .then(cached => cached || fetch(e.request).then(res => {
          if (contenuVersionne(url, res)) {
            const copy = res.clone();
            caches.open(CACHE).then(c => c.put(e.request, copy)).catch(() => {});
          }
          return res;
        }))
        .catch(() => new Response("", { status: 503 }))
    );
    return;
  }

  // Icônes, manifest et assets → stale-while-revalidate
  e.respondWith(
    caches.match(e.request).then(cached => {
      const network = fetch(e.request).then(res => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then(c => c.put(e.request, copy)).catch(() => {});
        }
        return res;
      }).catch(() => {
        // Réseau absent : on sert depuis le cache et on notifie l'app
        if (cached) {
          self.clients.matchAll({ includeUncontrolled: true }).then(clients =>
            clients.forEach(c => c.postMessage({ type: "OFFLINE" }))
          );
        }
        return cached || new Response("", { status: 503 });
      });
      return cached || network;
    // caches.match peut rejeter (Safari navigation privée) → on tente le réseau,
    // et on ne laisse JAMAIS respondWith recevoir un rejet non géré.
    }).catch(() => fetch(e.request).catch(() => new Response("", { status: 503 })))
  );
});
