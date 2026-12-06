// Résumé du jour sur un appareil. Seuls ces libellés produit quittent la fonction.
const ECRANS = new Map(Object.entries({ feed: 'Fil', profiles: 'Profil', explore: 'Explorer', irl: 'Rencontrer', messages: 'Messages', studio: 'Studio' }));
const NAVIGATEURS = new Map(Object.entries({ chrome: 'Chrome', safari: 'Safari', firefox: 'Firefox', edge: 'Edge', samsung: 'Samsung Internet', opera: 'Opera', other: 'Autre' }));
const RESEAUX = new Map(Object.entries({ 'slow-2g': '2G lente', '2g': '2G', '3g': '3G', '4g': '4G' }));

// Les lots d'événements peuvent arriver ensemble ou en retard. La durée utilise
// l'heure de l'appareil et réunit les fenêtres de présence des différents onglets.
function presenceObservee(sessions, depuis, jusqua) {
  const segments = [];
  for (const signaux of sessions.values()) {
    let precedent = null;
    for (const signal of signaux.sort((a, b) => a.t - b.t || Number(a.fin) - Number(b.fin))) {
      const { t, fin, battement } = signal;
      // Un intervalle entre battements peut atteindre 240 s sous délestage.
      const delai = battement && precedent?.battement ? 270000 : 90000;
      if (precedent && t > precedent.t && t - precedent.t <= delai) {
        const debut = Math.max(depuis, precedent.t), finSegment = Math.min(jusqua, t);
        if (finSegment > debut) segments.push([debut, finSegment]);
      }
      precedent = fin ? null : signal;
    }
  }
  if (!segments.length) return null;
  let duree = 0, fin = -Infinity;
  for (const [debut, finSegment] of segments.sort((a, b) => a[0] - b[0])) {
    duree += Math.max(0, finSegment - Math.max(debut, fin));
    fin = Math.max(fin, finSegment);
  }
  return Math.round(duree / 1000);
}

export function resumerDetailOuverture(lignes, partiel = false, depuis = 0, jusqua = Date.now()) {
  // L'horloge du navigateur départage les événements reçus dans le même lot.
  // Une horloge hors journée ou postérieure à la réception n'impose pas son ordre.
  const instant = (r) => {
    const client = Date.parse(r.client_ts), reception = Date.parse(r.received_at);
    return client >= depuis && client <= reception ? client : reception;
  };
  const lues = (lignes || []).filter(r => {
    const t = Date.parse(r.received_at);
    return t >= depuis && t <= jusqua;
  }).sort((a, b) => instant(a) - instant(b));
  if (!lues.length) return null;
  const sessions = new Map(), ecrans = new Set();
  let clics = 0, vues = 0, erreurs = 0, navigateur = null, reseau = null, mode = null;
  for (const r of lues) {
    if (r.type === 'click') clics++;
    if (r.type === 'nav' && r.action === 'screen_view') vues++;
    if (r.type === 'error') erreurs++;
    const ecran = ECRANS.get(r.screen);
    if (ecran) ecrans.add(ecran);
    navigateur = NAVIGATEURS.get(r.browser) || navigateur;
    reseau = RESEAUX.get(r.connection) || reseau;
    if (r.mode === 'pwa' || r.mode === 'web') mode = r.mode;
    if (typeof r.session_id !== 'string' || !/^[a-zA-Z0-9_-]{1,80}$/.test(r.session_id)) continue;
    if (!sessions.has(r.session_id)) sessions.set(r.session_id, []);
    const fin = (r.type === 'lifecycle' && r.action === 'hidden') || (r.type === 'session' && r.action === 'end');
    const visible = (r.type === 'lifecycle' && ['visible', 'heartbeat'].includes(r.action)) || (r.type === 'session' && r.action === 'start') || r.type === 'click' || (r.type === 'nav' && r.action === 'screen_view');
    const t = Date.parse(r.client_ts);
    if ((visible || fin) && Number.isFinite(t)) sessions.get(r.session_id).push({ t, fin, battement: r.type === 'lifecycle' && r.action === 'heartbeat' });
  }
  return { partiel, sessions: sessions.size, clics, vues, erreurs, presenceSec: presenceObservee(sessions, depuis, jusqua), ecrans: [...ecrans], navigateur, reseau, mode };
}
