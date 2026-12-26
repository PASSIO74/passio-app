// Désabonnement confirmé → les lectures privées repartent par une autorisation neuve.
// Banc hors ligne : comptes, courtier et base FICTIFS ; aucun réseau, aucun secret.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { lireSource } from "../../scripts/lib/sources-app.cjs";

const lot02 = lireSource("js/app-02-state-utils.js");
const MODULE = lot02.slice(lot02.indexOf('// PRIVATE MEDIA CLIENT v1'), lot02.indexOf('// END PRIVATE MEDIA CLIENT v1'));
const lot08 = lireSource("js/app-08-ui-modals-tour.js");
const SUIVRE = lot08.slice(lot08.indexOf('async function supaUnfollowUser('), lot08.indexOf('async function supaLoadFollowing('));
const A = '00000000-0000-4000-8000-00000000000a', B = '00000000-0000-4000-8000-00000000000b';
const ORIGINE = 'https://app.invalid';
const ref = (id) => `https://media.passio.invalid/private-media/posts/${id}/${A}/original`;
const chemin = (id) => `${ORIGINE}/private-media/posts/${id}/${A}/original`;

function noeud(tag = 'IMG', viewer = null) {
  const attrs = new Map();
  return { tagName: tag, isConnected: true, pause() {}, load() {},
    closest: (s) => (s === '#fullImgViewer' ? viewer : null),
    getAttribute: (n) => (attrs.has(n) ? attrs.get(n) : null), setAttribute: (n, v) => attrs.set(n, String(v)), removeAttribute: (n) => attrs.delete(n) };
}

function fixture(options = {}) {
  const appels = [], nodes = [], revoked = [], autorises = new Set(options.autorises || []);
  const sandbox = {
    URL: class extends URL { static revokeObjectURL(v) { revoked.push(v); URL.revokeObjectURL(v); } },
    Blob, AbortController, ReadableStream, Response, setTimeout, clearTimeout,
    location: { origin: ORIGINE }, MY_UID: A, _supaReal: true, navigator: {},
    document: { querySelectorAll: (s) => (s === '[data-pmp-epoch]' ? nodes.filter((n) => n.getAttribute('data-pmp-epoch') !== null) : nodes.slice()) },
    supa: { auth: { async getSession() { return { data: { session: { user: { id: sandbox.MY_UID }, access_token: 'fictif.' + sandbox.MY_UID.slice(-1) + '.sig', expires_at: Date.now() / 1000 + 3600 } } }; } } },
    // Courtier fictif : il relit les droits À CHAQUE lecture (le compte du jeton, le chemin).
    async fetch(input, init) {
      appels.push({ input, auth: init.headers && init.headers.Authorization });
      if (!autorises.has(input)) return new Response('', { status: 403 });
      return new Response(new Uint8Array([1, 2, 3]), { headers: { 'Content-Type': 'image/webp', 'Cache-Control': 'private, no-store' } });
    },
  };
  sandbox.window = sandbox;
  vm.runInNewContext(MODULE + '\n' + (options.suivre ? SUIVRE : ''), sandbox);
  return { sandbox, api: sandbox.passioMediaProteges, appels, nodes, revoked, autorises };
}

test('autorisé puis refusé : l’image décodée part, la lecture suivante redemande une autorisation', async () => {
  const f = fixture({ autorises: [chemin('prive'), chemin('public')] });
  const prive = noeud(), publique = noeud(); f.nodes.push(prive, publique);
  const urlPrive = await f.api.charger(ref('prive'), 'image', prive); prive.setAttribute('src', urlPrive);
  const urlPublique = await f.api.charger(ref('public'), 'image', publique); publique.setAttribute('src', urlPublique);
  let visionneuseRetiree = false; const copie = noeud('IMG', { remove() { visionneuseRetiree = true; } });
  copie.setAttribute('src', urlPrive); f.nodes.push(copie);

  // Retrait SQL de l'abonnement : le serveur refuse désormais ce chemin.
  f.autorises.delete(chemin('prive'));
  // Le défaut : sans invalidation, le même compte relit le Blob en mémoire, sans redemander.
  const avant = f.appels.length;
  assert.equal(await f.api.charger(ref('prive'), 'image', prive), urlPrive);
  assert.equal(f.appels.length, avant);

  const compte = f.api.capture();
  assert.equal(f.api.relireAutorisations(compte), true);
  assert.ok(f.revoked.includes(urlPrive));
  assert.equal(prive.getAttribute('src'), null);
  assert.equal(prive.getAttribute('data-pmp-src'), chemin('prive'));
  assert.equal(visionneuseRetiree, true);
  // Identité et époque d'écriture intactes : pas de déconnexion simulée.
  assert.equal(f.api.courant(compte), true);

  await assert.rejects(f.api.charger(ref('prive'), 'image', prive));
  const lecture = f.appels.at(-1);
  assert.equal(lecture.input, chemin('prive')); assert.equal(lecture.auth, 'Bearer fictif.a.sig');
  // Un visuel toujours autorisé revient par une relecture normale.
  const n = f.appels.length;
  const neuve = await f.api.charger(ref('public'), 'image', publique);
  assert.notEqual(neuve, urlPublique); assert.equal(f.appels.length, n + 1);
});

test('lecture en vol pendant le désabonnement : son résultat n’est jamais affiché', async () => {
  const f = fixture({ autorises: [chemin('prive')] });
  let liberer; const tenu = new Promise((r) => { liberer = r; });
  const reel = f.sandbox.fetch; f.sandbox.fetch = async (i, init) => { await tenu; return reel(i, init); };
  const el = noeud(); f.nodes.push(el);
  const enVol = f.api.charger(ref('prive'), 'image', el);
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(f.api.relireAutorisations(f.api.capture()), true);
  liberer();
  await assert.rejects(enVol);
  assert.equal(f.api.etat().images, 0);
});

test('écriture en cours préservée', async () => {
  const f = fixture({ autorises: [chemin('prive')] });
  let finir, signal; const attente = new Promise((r) => { finir = r; });
  const ecriture = f.api.avecSession(async (ctx) => { signal = ctx.signal; await attente; return 'écrit'; });
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(f.api.relireAutorisations(f.api.capture()), true);
  finir();
  assert.equal(await ecriture, 'écrit'); assert.equal(signal.aborted, false);
});

test('réponse tardive : rien n’est retiré chez un autre compte ni après une reconnexion', async () => {
  const f = fixture({ autorises: [chemin('b')] });
  const deA = f.api.capture();
  f.api.invalider(B); f.sandbox.MY_UID = B;
  const el = noeud(); f.nodes.push(el);
  const url = await f.api.charger(ref('b'), 'image', el); el.setAttribute('src', url);
  assert.equal(f.api.relireAutorisations(deA), false);
  assert.equal(f.revoked.includes(url), false); assert.equal(el.getAttribute('src'), url);
  // Même compte, mais une reconnexion entre-temps (nouvelle époque d'identité).
  const deB = f.api.capture(); f.api.invalider(B);
  assert.equal(f.api.relireAutorisations(deB), false);
  // Aucun compte (visiteur) : rien.
  f.sandbox.MY_UID = null; assert.equal(f.api.relireAutorisations({ uid: null, epoch: 0 }), false);
});

function stubFollows(f, resultat) {
  f.sandbox._compteAuthReel = () => true;
  const fin = { select: () => (typeof resultat === 'function' ? resultat() : Promise.resolve(resultat)) };
  f.sandbox.supa.from = () => ({ delete: () => ({ eq: () => ({ eq: () => fin }) }) });
}

test('supaUnfollowUser : succès serveur → relecture ; échec, exception et mode local → rien', async () => {
  for (const [cas, resultat, attendu, invalide] of [
    ['succès', { data: [{ following_id: B }], error: null }, { ok: true }, true],
    ['déjà retiré sous ma session', { data: [], error: null }, { ok: true }, true],
    ['refus RLS', { data: null, error: { code: '42501' } }, { ok: false }, false],
    ['panne', () => Promise.reject(new Error('réseau')), { ok: false }, false],
  ]) {
    const f = fixture({ suivre: true, autorises: [chemin('prive')] });
    const el = noeud(); f.nodes.push(el);
    const url = await f.api.charger(ref('prive'), 'image', el); el.setAttribute('src', url);
    stubFollows(f, resultat);
    assert.deepEqual({ ...(await f.sandbox.supaUnfollowUser(B)) }, attendu, cas);
    assert.equal(f.revoked.includes(url), invalide, cas);
    assert.equal(el.getAttribute('src'), invalide ? null : url, cas);
  }
  const f = fixture({ suivre: true, autorises: [chemin('prive')] });
  const el = noeud(); f.nodes.push(el);
  const url = await f.api.charger(ref('prive'), 'image', el); el.setAttribute('src', url);
  f.sandbox._compteAuthReel = () => false;
  assert.deepEqual({ ...(await f.sandbox.supaUnfollowUser(B)) }, { ok: true, local: true });
  assert.equal(f.revoked.includes(url), false);
});

test('supaUnfollowUser : réponse tardive arrivée sous un autre compte → aucune invalidation chez lui', async () => {
  const f = fixture({ suivre: true, autorises: [chemin('b')] });
  let liberer; stubFollows(f, () => new Promise((r) => { liberer = r; }));
  const desabonnement = f.sandbox.supaUnfollowUser(B);
  await new Promise((r) => setTimeout(r, 0));
  f.api.invalider(B); f.sandbox.MY_UID = B;
  const el = noeud(); f.nodes.push(el);
  const url = await f.api.charger(ref('b'), 'image', el); el.setAttribute('src', url);
  liberer({ data: [{ following_id: B }], error: null });
  assert.deepEqual({ ...(await desabonnement) }, { ok: true });
  assert.equal(f.revoked.includes(url), false); assert.equal(el.getAttribute('src'), url);
});
