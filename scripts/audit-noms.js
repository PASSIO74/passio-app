#!/usr/bin/env node
// Audit des NOMS (npm run audit:noms) — le filet que les expressions régulières ne tendent pas (2026-12-24).
// Tous les js/* sont des scripts classiques qui partagent leurs globales. Deux pannes ne se voient qu'à l'exécution :
//   ① une fonction FANTÔME : `maFonction()` renommée ou retirée ailleurs → ReferenceError au premier appel ;
//   ② une fonction ÉCRASÉE : `maFonction = valeur` (sans `window.`) → le prochain appel lève. C'est le bouton
//      « Message », cassé un mois (2026-11-22 → 12-13) ; audit-globals ne lit que la forme `window.X = …`.
// Ici le code est analysé (acorn), chaque nom est résolu dans ses portées : un paramètre ou une variable locale du
// même nom qu'une globale ne trompe pas l'audit. Un nom inconnu mais GARDÉ par `typeof X` dans le même fichier est
// admis (`window.X` lu dans le même fichier vaut garde) : le code dit lui-même qu'il peut manquer.
const fs = require("fs");
const path = require("path");
const acorn = require("acorn");

// Fournis par le navigateur, ou par une bibliothèque chargée à la demande. Liste FERMÉE : un ajout se justifie.
const NAVIGATEUR = new Set(("window document navigator location history screen console self globalThis top parent opener frames "
  + "localStorage sessionStorage indexedDB caches crypto performance fetch Request Response Headers FormData Blob File FileReader URL URLSearchParams "
  + "setTimeout clearTimeout setInterval clearInterval queueMicrotask requestAnimationFrame cancelAnimationFrame requestIdleCallback cancelIdleCallback structuredClone "
  + "addEventListener removeEventListener dispatchEvent postMessage matchMedia getComputedStyle getSelection scrollTo scrollBy alert confirm prompt open close print "
  + "innerWidth innerHeight devicePixelRatio visualViewport scrollX scrollY isSecureContext origin event name btoa atob createImageBitmap "
  + "Event CustomEvent MouseEvent KeyboardEvent PointerEvent TouchEvent InputEvent PopStateEvent ErrorEvent MessageEvent StorageEvent DragEvent ClipboardEvent DataTransfer "
  + "Node Element HTMLElement HTMLInputElement HTMLTextAreaElement HTMLImageElement HTMLVideoElement HTMLAudioElement HTMLMediaElement HTMLCanvasElement HTMLSelectElement HTMLButtonElement HTMLAnchorElement SVGElement DocumentFragment Document ShadowRoot Range NodeFilter Text "
  + "Image Audio Option Path2D DOMParser DOMException DOMRect DOMMatrix XMLSerializer XMLHttpRequest WebSocket EventSource BroadcastChannel MessageChannel Worker CSS CSSStyleSheet "
  + "MutationObserver IntersectionObserver ResizeObserver PerformanceObserver AbortController AbortSignal Notification PushManager ServiceWorkerRegistration "
  + "MediaRecorder MediaStream MediaSource AudioContext webkitAudioContext OfflineAudioContext RTCPeerConnection RTCSessionDescription RTCIceCandidate SpeechRecognition webkitSpeechRecognition SpeechSynthesisUtterance speechSynthesis "
  + "OffscreenCanvas ImageData ImageBitmap ImageDecoder VideoDecoder VideoEncoder VideoFrame EncodedVideoChunk TextEncoder TextDecoder ReadableStream WritableStream TransformStream CompressionStream DecompressionStream IDBKeyRange CanvasRenderingContext2D "
  + "undefined NaN Infinity isNaN isFinite parseInt parseFloat encodeURIComponent decodeURIComponent encodeURI decodeURI escape unescape eval arguments "
  + "Object Array String Number Boolean Symbol BigInt Function Math Date RegExp JSON Promise Proxy Reflect Map Set WeakMap WeakSet WeakRef FinalizationRegistry Intl Atomics WebAssembly "
  + "Error TypeError RangeError SyntaxError ReferenceError EvalError URIError AggregateError "
  + "ArrayBuffer SharedArrayBuffer DataView Int8Array Uint8Array Uint8ClampedArray Int16Array Uint16Array Int32Array Uint32Array Float32Array Float64Array BigInt64Array BigUint64Array").split(" "));

const motif = (n, ajoute) => {
  if (!n) return;
  if (n.type === "Identifier") ajoute(n.name);
  else if (n.type === "ObjectPattern") n.properties.forEach((p) => motif(p.type === "RestElement" ? p.argument : p.value, ajoute));
  else if (n.type === "ArrayPattern") n.elements.forEach((e) => motif(e, ajoute));
  else if (n.type === "AssignmentPattern") motif(n.left, ajoute);
  else if (n.type === "RestElement") motif(n.argument, ajoute);
};
const estFonction = (n) => /^(FunctionDeclaration|FunctionExpression|ArrowFunctionExpression)$/.test(n.type);
const enfants = (n) => {
  const out = [];
  for (const k of Object.keys(n)) {
    if (k === "type" || k === "loc" || k === "start" || k === "end") continue;
    const v = n[k];
    if (Array.isArray(v)) v.forEach((x) => x && typeof x.type === "string" && out.push(x));
    else if (v && typeof v.type === "string") out.push(v);
  }
  return out;
};
// `var` et (pour l'app, en mode non strict) les fonctions de bloc remontent à la fonction qui les contient.
function varsDe(n, portee) {
  for (const e of enfants(n)) {
    if (e.type === "VariableDeclaration" && e.kind === "var") e.declarations.forEach((d) => motif(d.id, (x) => portee.set(x, "var")));
    if (e.type === "FunctionDeclaration") { if (!portee.has(e.id.name)) portee.set(e.id.name, "function"); continue; }
    if (estFonction(e)) continue;
    varsDe(e, portee);
  }
}
function lexiquesDe(liste, portee) {
  for (const s of liste) {
    if (s.type === "VariableDeclaration" && s.kind !== "var") s.declarations.forEach((d) => motif(d.id, (x) => portee.set(x, s.kind)));
    if (s.type === "ClassDeclaration") portee.set(s.id.name, "class");
    if (s.type === "FunctionDeclaration") portee.set(s.id.name, "function");
  }
}

/** `fichiers` = [{ nom, source }]. Rend { inconnus, ecrasees, globales } — PUR, éprouvé par tests/ci/audit-noms.test.mjs. */
function analyser(fichiers) {
  const globales = new Map(); // nom → genre
  const affectes = new Set(); // window.X = …
  const arbres = [];
  for (const { nom, source } of fichiers) {
    const arbre = acorn.parse(source, { ecmaVersion: "latest", sourceType: "script", locations: true, allowHashBang: true });
    const p = new Map();
    varsDe(arbre, p);
    lexiquesDe(arbre.body, p);
    for (const [x, genre] of p) if (globales.get(x) !== "function") globales.set(x, genre);
    arbres.push({ nom, arbre });
    (function voir(n) {
      if (n.type === "MemberExpression" && !n.computed && n.object.type === "Identifier" && /^(window|globalThis)$/.test(n.object.name)) n.surFenetre = true; // pas `self` : `var self = this` est courant ici
      if (n.type === "AssignmentExpression" && n.left.type === "MemberExpression" && !n.left.computed && n.left.object.type === "Identifier"
        && /^(window|globalThis)$/.test(n.left.object.name)) affectes.add(n.left.property.name);
      enfants(n).forEach(voir);
    })(arbre);
  }
  const inconnus = [], ecrasees = [];
  for (const { nom, arbre } of arbres) {
    const gardes = new Set(), manquants = [], appelsFenetre = [];
    const connu = (x, portees) => portees.some((p) => p.has(x));
    const lire = (n, portees) => {
      if (connu(n.name, portees) || globales.has(n.name) || affectes.has(n.name) || NAVIGATEUR.has(n.name)) return;
      manquants.push({ nom: n.name, ou: nom + ":" + n.loc.start.line });
    };
    // Une affectation nue à une FONCTION globale : la fonction est détruite, sauf si la valeur est elle-même une fonction (enveloppe voulue).
    const ecrire = (cible, valeur, portees) => motif(cible, (x) => {
      if (connu(x, portees)) return;
      if (globales.get(x) === "function" && !(valeur && estFonction(valeur))) ecrasees.push({ nom: x, ou: nom + ":" + cible.loc.start.line });
      else if (!globales.has(x) && !affectes.has(x) && !NAVIGATEUR.has(x)) manquants.push({ nom: x, ou: nom + ":" + cible.loc.start.line });
    });
    const motifExprs = (n, portees) => { // valeurs par défaut et clés calculées d'un motif
      if (!n) return;
      if (n.type === "AssignmentPattern") { motifExprs(n.left, portees); visiter(n.right, portees); }
      else if (n.type === "ObjectPattern") n.properties.forEach((p) => { if (p.type === "RestElement") return motifExprs(p.argument, portees); if (p.computed) visiter(p.key, portees); motifExprs(p.value, portees); });
      else if (n.type === "ArrayPattern") n.elements.forEach((e) => motifExprs(e, portees));
      else if (n.type === "RestElement") motifExprs(n.argument, portees);
      else if (n.type === "MemberExpression") visiter(n, portees);
    };
    function visiter(n, portees) {
      if (!n) return;
      if (n.type === "Identifier") return lire(n, portees);
      if (estFonction(n) || n.type === "StaticBlock") {
        const p = new Map([["arguments", "var"]]);
        if (n.type === "FunctionExpression" && n.id) p.set(n.id.name, "nom");
        (n.params || []).forEach((x) => motif(x, (y) => p.set(y, "param")));
        const corps = n.type === "StaticBlock" ? n : n.body;
        if (corps.type === "BlockStatement" || n.type === "StaticBlock") { varsDe(corps, p); lexiquesDe(corps.body, p); }
        const q = [p, ...portees];
        (n.params || []).forEach((x) => motifExprs(x, q));
        return corps.type === "BlockStatement" || n.type === "StaticBlock" ? corps.body.forEach((s) => visiter(s, q)) : visiter(corps, q);
      }
      switch (n.type) {
        case "Program": return n.body.forEach((s) => visiter(s, portees));
        case "BlockStatement": { const p = new Map(); lexiquesDe(n.body, p); return n.body.forEach((s) => visiter(s, [p, ...portees])); }
        case "SwitchStatement": { visiter(n.discriminant, portees); const p = new Map(); n.cases.forEach((c) => lexiquesDe(c.consequent, p)); const q = [p, ...portees];
          return n.cases.forEach((c) => { visiter(c.test, q); c.consequent.forEach((s) => visiter(s, q)); }); }
        case "ForStatement": case "ForInStatement": case "ForOfStatement": {
          const p = new Map(), tete = n.init || n.left; if (tete && tete.type === "VariableDeclaration") lexiquesDe([tete], p);
          const q = [p, ...portees];
          if (n.type !== "ForStatement" && n.left.type !== "VariableDeclaration") { ecrire(n.left, null, q); motifExprs(n.left, q); visiter(n.right, q); return visiter(n.body, q); }
          return enfants(n).forEach((e) => visiter(e, q));
        }
        case "CatchClause": { const p = new Map(); motif(n.param, (x) => p.set(x, "param")); return visiter(n.body, [p, ...portees]); }
        case "VariableDeclarator": motifExprs(n.id, portees);
          return visiter(n.init, portees);
        case "ClassDeclaration": case "ClassExpression": { const p = new Map(); if (n.id) p.set(n.id.name, "class"); visiter(n.superClass, portees); return visiter(n.body, [p, ...portees]); }
        case "MemberExpression":
          // `if (!window.X)` : le code demande si X existe avant de s'en servir (API absente, bibliothèque tardive).
          if (n.surFenetre) { gardes.add(n.property.name); return undefined; }
          visiter(n.object, portees); return n.computed ? visiter(n.property, portees) : undefined;
        case "Property": case "MethodDefinition": case "PropertyDefinition": if (n.computed) visiter(n.key, portees); return visiter(n.value, portees);
        case "MetaProperty": return undefined;
        // `window.X()` sans garde : c'est un appel, pas une question.
        case "CallExpression":
          if (n.callee.surFenetre && !n.optional) appelsFenetre.push({ nom: n.callee.property.name, ou: nom + ":" + n.loc.start.line });
          else visiter(n.callee, portees);
          return n.arguments.forEach((a) => visiter(a, portees));
        case "LabeledStatement": return visiter(n.body, portees);
        case "BreakStatement": case "ContinueStatement": return undefined;
        case "UnaryExpression": if (n.operator === "typeof" && n.argument.type === "Identifier") { if (!connu(n.argument.name, portees)) gardes.add(n.argument.name); return undefined; } return visiter(n.argument, portees);
        case "UpdateExpression": if (n.argument.type === "Identifier") return ecrire(n.argument, null, portees); return visiter(n.argument, portees);
        case "AssignmentExpression":
          if (n.left.type === "MemberExpression") visiter(n.left, portees); else { ecrire(n.left, n.operator === "=" ? n.right : null, portees); motifExprs(n.left, portees); }
          return visiter(n.right, portees);
        default: return enfants(n).forEach((e) => visiter(e, portees));
      }
    }
    visiter(arbre, []);
    for (const a of appelsFenetre) if (!globales.has(a.nom) && !affectes.has(a.nom) && !NAVIGATEUR.has(a.nom)) manquants.push(a);
    inconnus.push(...manquants.filter((m) => !gardes.has(m.nom)));
  }
  return { inconnus, ecrasees, globales };
}

module.exports = { analyser };

if (require.main === module) {
  const RACINE = path.join(__dirname, "..");
  // Ce que la page exécute : js/*.js et les scripts en ligne d'index.html (leurs globales comptent).
  const fichiers = fs.readdirSync(path.join(RACINE, "js")).filter((f) => f.endsWith(".js")).map((f) => ({ nom: "js/" + f, source: fs.readFileSync(path.join(RACINE, "js", f), "utf8") }));
  const page = fs.readFileSync(path.join(RACINE, "index.html"), "utf8");
  let i = 0;
  for (const m of page.matchAll(/<script(?![^>]*\bsrc=)([^>]*)>([\s\S]*?)<\/script>/g)) {
    if (/type="(?!text\/javascript|module)/.test(m[1])) continue;
    fichiers.push({ nom: "index.html(script " + ++i + ")", source: m[2] });
  }
  const { inconnus, ecrasees, globales } = analyser(fichiers);
  for (const x of ecrasees) console.log(`✗ ${x.ou} — \`${x.nom} = …\` ÉCRASE la fonction globale ${x.nom} : son prochain appel lèvera`);
  for (const x of inconnus) console.log(`✗ ${x.ou} — ${x.nom} n'existe nulle part : ReferenceError à l'exécution (faute de frappe, fonction renommée ou retirée)`);
  if (ecrasees.length || inconnus.length) { console.log(`\n${ecrasees.length} fonction(s) écrasée(s), ${inconnus.length} nom(s) inconnu(s).`); process.exit(1); }
  console.log(`OK — audit des noms : ${globales.size} globales, ${[...globales.values()].filter((g) => g === "function").length} fonctions, aucun nom inconnu, aucune fonction écrasée (${fichiers.length} scripts).`);
}
