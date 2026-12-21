import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {spawnSync} from 'node:child_process';
import {chargerFonction} from './lib/executer-fonction.mjs';
import {parse} from './lib/yaml-mini.mjs';
import {evaluer} from './lib/expression-github.mjs';
import {createPrivateMediaHandler} from '../../supabase/functions/_shared/medias-proteges.js';
import {createSupabaseMediaDependencies} from '../../supabase/functions/_shared/medias-proteges-supabase.js';
import {verifierMediaPrive} from '../../scripts/fumee-private-media.mjs';
const SOURCE=fs.readFileSync('supabase/functions/private-media/index.ts','utf8');
const REVISION='1'.repeat(40),BASE='https://fcksxofaelcdmmifnwjo.supabase.co';
async function load({missing=false,active=false,user=false,session=false}={}){
  const calls=[];
  const createClient=(url,key,options)=>{calls.push({kind:'client',url,key,options});return{
    auth:{getUser:async token=>{calls.push({kind:'verify',token});return{data:{user:user?{id:'11111111-1111-4111-8111-111111111111'}:null},error:null};}},
    rpc:name=>({abortSignal:async()=>{calls.push({kind:'rpc',name});return{data:name==='media_proteges_actifs'?active:session,error:null};}}),
  };};
  const config={SUPABASE_URL:BASE,SUPABASE_ANON_KEY:'SYNTHETIC_ANON',SUPABASE_SERVICE_ROLE_KEY:'SYNTHETIC_SERVICE'};
  const handler=await chargerFonction(SOURCE,{env:n=>missing?undefined:config[n],modules:{
    'https://esm.sh/@supabase/supabase-js@2.118.0':{createClient},
    '../_shared/medias-proteges.js':{createPrivateMediaHandler},
    '../_shared/medias-proteges-supabase.js':{createSupabaseMediaDependencies:args=>{
      assert.equal(args.serviceKey,'SYNTHETIC_SERVICE');return createSupabaseMediaDependencies({...args,fetchImpl:()=>{throw Error('NETWORK_FORBIDDEN');}});
    }},
    '../_shared/revision.js':{REVISION},
  }});return{handler,calls};
}
test('vrai index : capabilities désactivées et cinq probes sans données ni réseau',async()=>{
  const {handler,calls}=await load();let n=0;
  const result=await verifierMediaPrive({baseUrl:BASE,revision:REVISION,actif:false,fetchFn:(url,init)=>{n++;return handler(new Request(url,init));}});
  assert.equal(result.status,'PRIVATE_MEDIA_VERIFIED');assert.equal(n,5);
  assert.equal(result.uploads_enabled,false);assert.equal(calls.filter(c=>c.kind==='rpc').length,2);
  assert.ok(calls.filter(c=>c.kind==='client').every(c=>c.key==='SYNTHETIC_ANON'&&!Object.values(c.options.global.headers).includes('SYNTHETIC_SERVICE')));
});
// Depuis l'ouverture du 19/11, le courtier se redéploie pendant qu'il sert : la fumée attend l'état LU en base.
test('vrai index : capabilities OUVERTES, mêmes cinq probes — le courtier ouvert passe la fumée quand le réglage lu est ouvert',async()=>{
  const {handler,calls}=await load({active:true});let n=0;
  const result=await verifierMediaPrive({baseUrl:BASE,revision:REVISION,actif:true,fetchFn:(url,init)=>{n++;return handler(new Request(url,init));}});
  assert.equal(result.status,'PRIVATE_MEDIA_VERIFIED');assert.equal(n,5);
  assert.equal(result.uploads_enabled,true);assert.equal(result.reads_enabled,true);
  assert.ok(calls.filter(c=>c.kind==='client').every(c=>c.key==='SYNTHETIC_ANON'&&!Object.values(c.options.global.headers).includes('SYNTHETIC_SERVICE')));
});
test('JWT fourni invalide : aucun repli anon, vérification utilisateur requise',async()=>{
  const {handler,calls}=await load();const r=await handler(new Request(BASE+'/functions/v1/private-media/capabilities',{headers:{Authorization:'Bearer x.y.z'}}));
  assert.equal(r.status,401);assert.equal(await r.text(),'');assert.equal(calls.filter(c=>c.kind==='verify').length,1);assert.equal(calls.filter(c=>c.kind==='rpc').length,0);
});
test('session révoquée : même un getUser valide ne suffit pas',async()=>{
  const {handler,calls}=await load({user:true,session:false});const r=await handler(new Request(BASE+'/functions/v1/private-media/capabilities',{headers:{Authorization:'Bearer x.y.z'}}));
  assert.equal(r.status,401);assert.deepEqual(calls.filter(c=>c.kind==='rpc').map(c=>c.name),['media_session_active']);
});
test('configuration absente : 503, révision et journaux fermés',async()=>{
  const previous=console.warn,logs=[];console.warn=x=>logs.push(JSON.parse(x));
  try{const {handler,calls}=await load({missing:true});const r=await handler(new Request(BASE+'/functions/v1/private-media/capabilities'));
    assert.equal(r.status,503);assert.equal(r.headers.get('X-Passio-Revision'),REVISION);assert.equal(await r.text(),'');assert.deepEqual(calls,[]);
    assert.deepEqual(logs,[{event:'private_media_unavailable',status:503}]);
  }finally{console.warn=previous;}
});
test('la fumée refuse un état qui diverge du réglage lu, un état non lu, une mauvaise révision ou un cache permissif',async()=>{
  // Dans les deux sens : un courtier ouvert quand la coupure est posée, un courtier fermé quand elle est levée.
  for(const [active,actif] of [[true,false],[false,true]]){
    const {handler}=await load({active});await assert.rejects(verifierMediaPrive({baseUrl:BASE,revision:REVISION,actif,fetchFn:(u,i)=>handler(new Request(u,i))}),`courtier ${active}, réglage lu ${actif}`);
  }
  // Un état non lu ne se devine pas : ni « fermé » par défaut, ni une chaîne.
  for(const actif of [undefined,null,'true','false',0,1]){
    let n=0;const {handler}=await load();
    await assert.rejects(verifierMediaPrive({baseUrl:BASE,revision:REVISION,actif,fetchFn:(u,i)=>{n++;return handler(new Request(u,i));}}),String(actif));
    assert.equal(n,0,'aucune requête ne part sans état attendu');
  }
  for(const change of [r=>r.headers.set('X-Passio-Revision','2'.repeat(40)),r=>r.headers.delete('Cache-Control')]){
    const {handler:h}=await load();await assert.rejects(verifierMediaPrive({baseUrl:BASE,revision:REVISION,actif:false,fetchFn:async(u,i)=>{const r=await h(new Request(u,i));change(r);return r;}}));
  }
});
test('la fumée refuse cible libre et surplus de contenu public avant de qualifier',async()=>{
  let calls=0;await assert.rejects(verifierMediaPrive({baseUrl:'https://outside.invalid',revision:REVISION,actif:false,fetchFn:()=>{calls++;}}));assert.equal(calls,0);
  const headers={'Cache-Control':'no-store','CDN-Cache-Control':'no-store','Netlify-CDN-Cache-Control':'no-store','X-Passio-Revision':REVISION};
  await assert.rejects(verifierMediaPrive({baseUrl:BASE,revision:REVISION,actif:false,fetchFn:async()=>new Response('x'.repeat(8193),{headers})}));
});
test('cible Edge : seuls deux couples fixes, staging seulement sur demande manuelle',()=>{
  const w=parse(fs.readFileSync('.github/workflows/edge-functions.yml','utf8'));
  const expr=x=>x.slice(3,-2).trim();
  for(const [event,target,ref]of[['push',undefined,'njkiyoklssvefstljemx'],['workflow_dispatch','production','njkiyoklssvefstljemx'],['workflow_dispatch','staging','fcksxofaelcdmmifnwjo'],['push','staging','njkiyoklssvefstljemx']]){
    const c={github:{event_name:event,event:{inputs:{cible:target}}}};
    assert.equal(evaluer(expr(w.env.PROJECT_REF),c),ref);assert.equal(evaluer(expr(w.env.SUPABASE_URL),c),'https://'+ref+'.supabase.co');
  }
  assert.deepEqual(w.on.workflow_dispatch.inputs.cible.options,['production','staging']);
  const guard=w.jobs.deployer.steps.find(s=>String(s.name).startsWith('Cible —'));
  assert.ok(guard);assert.ok(w.jobs.deployer.steps.indexOf(guard)<w.jobs.deployer.steps.findIndex(s=>s.env?.SUPABASE_ACCESS_TOKEN));
  for(const [target,event,status]of[['','push',0],['','workflow_dispatch',1],['production','workflow_dispatch',0],['staging','workflow_dispatch',0],['staging','push',1],['other','workflow_dispatch',1],['staging;echo injected','workflow_dispatch',1]]){
    const r=runBash(guard.run,{ENTREE_CIBLE:target,GITHUB_EVENT_NAME:event});
    assert.equal(r.status,status,r.stderr);assert.doesNotMatch(r.stdout,/^injected$/m);
  }
});

function runBash(script, variables) {
  const env = { PATH: process.env.PATH, ...variables };
  for (const key of ['SystemRoot', 'WINDIR']) if (process.env[key]) env[key] = process.env[key];
  const result = spawnSync('bash', ['--noprofile', '--norc', '-c', script], {
    env, encoding: 'utf8', windowsHide: true, timeout: 5000,
  });
  assert.ifError(result.error);
  return result;
}

// Depuis le 2026-12-21, DEUX fonctions vérifient elles-mêmes leurs appelants, et elles seules :
// private-media (lectures publiques sous RLS) et paiements (le webhook de Stripe n'a pas de jeton
// PASSIO : sa preuve est la signature Stripe ; l'autre porte exige le JWT — paiements-chemins ①, ⑤).
const SANS_JWT_PASSERELLE = ['private-media', 'paiements'];
test('la commande de déploiement réserve la vérification JWT dans le handler à private-media et à paiements', () => {
  const workflow = parse(fs.readFileSync('.github/workflows/edge-functions.yml', 'utf8'));
  const deploy = workflow.jobs.deployer.steps.find(step => step.name === 'Déployer');
  // CLI synthétique, aucun exécutable ni secret de déploiement accessible dans ce shell.
  const local = 'PATH=/nonexistent\nsupabase() { printf "CLI %s\\n" "$*"; }\n' + deploy.run;
  const functions = Object.keys(JSON.parse(fs.readFileSync('.passio/deploiement/prerequis-fonctions.json', 'utf8')).fonctions);
  // Depuis le 2026-11-21 l'étape déploie le PLAN de la retenue (DEPLOYABLES), plus une liste écrite en dur.
  const jouer = plan => runBash(local, { PROJECT_REF: 'fixture', SUPABASE_ACCESS_TOKEN: 'fixture', GITHUB_ENV: '/dev/null', DEPLOYABLES: plan });
  const result = jouer(functions.join(' '));
  assert.equal(result.status, 0, result.stderr);
  const calls = result.stdout.split(/\r?\n/).filter(line => line.startsWith('CLI '));
  assert.deepEqual(calls.sort(), functions.map(name =>
    'CLI functions deploy ' + name + ' --project-ref fixture --yes' + (SANS_JWT_PASSERELLE.includes(name) ? ' --no-verify-jwt' : '')
  ).sort());
  assert.deepEqual(jouer('pilotage private-media').stdout.split(/\r?\n/).filter(line => line.startsWith('CLI ')),
    ['CLI functions deploy pilotage --project-ref fixture --yes', 'CLI functions deploy private-media --project-ref fixture --yes --no-verify-jwt']);
  // La liste reste fermée là où est le jeton : un nom hors liste arrête l'étape AVANT le premier déploiement.
  for (const plan of ['pilotage inconnue', 'private-media-bis', '--help pilotage']) {
    const refuse = jouer(plan);
    assert.equal(refuse.status, 1, plan);
    assert.doesNotMatch(refuse.stdout, /^CLI /m, plan);
  }
});
