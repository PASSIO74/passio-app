import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const client=readFileSync(new URL('../../js/app-07-ia-explore-irl.js',import.meta.url),'utf8');
const sql=readFileSync(new URL('../../migrations/migration_rencontres_validation_2026-11-16.sql',import.meta.url),'utf8');
// Le parseur Node distingue accolades de code, chaînes, regex et templates.
// Chaque candidat doit être une expression de fonction COMPLÈTE et valide.
function extraireFonction(source,name){
 const declarations=[...source.matchAll(new RegExp('^(?:async )?function '+name+'\\(', 'gm'))];
 assert.equal(declarations.length,1,'déclaration unique : '+name);
 const debut=declarations[0].index;
 for(let fin=source.indexOf('\n}',debut);fin!==-1;fin=source.indexOf('\n}',fin+2)){
  const candidat=source.slice(debut,fin+2);
  try{new vm.Script('('+candidat+'\n)');return candidat;}catch(e){if(!(e instanceof SyntaxError))throw e;}
 }
 assert.fail('fonction complète introuvable : '+name);
}
function fn(name){return extraireFonction(client,name);}
function contexte(extra={}){let messages=[];let ouvert=0;const c=vm.createContext({state:{},_pousserPushNotif:()=>{},toast:x=>messages.push(x),window:{_supaReal:true},_findCanonicalEvent:()=>({id:'e',convId:'evgrp_e'}),_canManageEvent:()=>true,openEventParticipantValidation:async()=>{ouvert++},_poserDemandesAValider:()=>{},_retraitParticipantEnAttente:()=>false,...extra});return {c,messages,get ouvert(){return ouvert}};}
test('un refus ou zéro ligne de la RPC ne devient jamais un succès local',async()=>{
 for(const reponse of [{data:false},{data:null},{error:{code:'42501'}}]){const t=contexte({supa:{rpc:async()=>reponse}});vm.runInContext(fn('validerEventParticipant'),t.c);assert.equal(await t.c.validerEventParticipant('e','u',true),false);assert.equal(t.ouvert,0);assert.match(t.messages[0],/non confirmée/);}
});
test('une panne est rendue comme non confirmée',async()=>{const t=contexte({supa:{rpc:async()=>{throw Error('offline')}}});vm.runInContext(fn('validerEventParticipant'),t.c);assert.equal(await t.c.validerEventParticipant('e','u',false),false);assert.equal(t.ouvert,0);});
test('la validation attend le verdict vrai avant de rafraîchir',async()=>{let args;const t=contexte({supa:{rpc:async(n,a)=>{args={n,a};return {data:true}}}});vm.runInContext(fn('validerEventParticipant'),t.c);assert.equal(await t.c.validerEventParticipant('e','u',true),true);assert.equal(args.n,'valider_participant');assert.equal(args.a.p_user_id,'u');assert.equal(t.ouvert,1);});
test('une ancienne discussion locale ne contourne pas le refus serveur',async()=>{let sorties=0,entrees=0;const t=contexte({allEvents:()=>[],_eventIsCancelled:()=>false,myRsvp:()=> 'going',getConversations:()=>[{id:'evgrp_e'}],_joinEventConversation:async()=>{entrees++;return false},closeEventDetail:()=>sorties++,goTo:()=>sorties++,setTimeout:()=>sorties++});vm.runInContext(fn('openEventChat'),t.c);await t.c.openEventChat('e');assert.equal(entrees,1);assert.equal(sorties,0);});
test('une demande confirmée réveille l’organisation sans doubler sa notification serveur',async()=>{
 for(const [reel,reponse] of [[true,true],[true,false],[false,null]]){
  const pushes=[],insertions=[];let relectures=0;
  const ev={id:'e',title:'Sortie',organizerId:'orga',fromSupabase:true,attendees:[],maybes:[],waitlist:[]};
  const c=vm.createContext({window:{_supaReal:reel},MY_UID:'participant',requireAdmission:async()=>true,
   _findCanonicalEvent:()=>ev,_eventIsCancelled:()=>false,myRsvp:()=>null,_eventIsFull:()=>false,
   _ajusterCompteInscrits:()=>{},_setMyRsvpLocal:()=>{},saveState:()=>{},_patchEventCardJoin:()=>{},
   _refreshEventDetailIfOpen:()=>{},supaSetEventRsvp:async()=>reponse,irlFunnelTrackJoin:()=>{},
   _majAdresseActivite:()=>{},signalerChangementSortie:()=>{relectures++},proposerRappelsActivite:()=>{},pushNotification:()=>{},escapeHtml:x=>x,
   toast:()=>{},_joinEventConversation:()=>{},_leaveEventConversation:()=>{},_etatParticipationAffiche:()=>'demande',
   supaInsertNotif:(...args)=>insertions.push(args),_pousserPushNotif:(...args)=>pushes.push(args)});
  // (2026-11-27) setEventRsvp est la FILE par activité ; le moteur est _setEventRsvpUn.
  vm.runInContext(readFileSync(new URL('../../js/participation.js',import.meta.url),'utf8'),c);
  vm.runInContext("let _vueRefusSortie=null; const _ecrituresRsvp=new Map(); var state={userEvents:[],seed:{events:[]}};"+fn('_suspendreLectureRefus')+fn('_sortiePourParticipation')+fn('_convergerApresRefus')+fn('_setEventRsvpUn')+fn('setEventRsvp'),c);await c.setEventRsvp('e','going');
  assert.equal(insertions.length,0,'la ligne de notification appartient au serveur');
  assert.equal(relectures,reel&&reponse===true?1:0,'Rencontrer relit la demande uniquement après enregistrement serveur');
  assert.equal(pushes.length,reel&&reponse===true?1:0,'aucun push après refus ou hors ligne');
  if(pushes.length)assert.deepEqual(pushes[0],['orga','event_join','']);
 }
});
test('la bascule de compte défait le geste en vol sans transférer de réponse ni écraser celle du compte suivant', async () => {
  for (const cas of ['inscription', 'retrait', 'relecture du refus', 'nouveau geste', 'nouvel utilisateur', 'état remplacé']) {
    let terminer, signaler;
    const attente = new Promise(resolve => { terminer = resolve; });
    const depart = new Promise(resolve => { signaler = resolve; });
    const suspendre = () => { signaler(); return attente; };
    const retrait = cas === 'retrait';
    const ev = { id: 'e', attendees: retrait ? ['orga', 'a'] : ['orga'], maybes: [], waitlist: [],
      counts: { going: retrait ? 2 : 1, confirmes: 1 }, fromSupabase: true };
    const effets = [], fins = [];
    const tel = { flowStart: () => 'geste-a', settle: (id, etape, ok, err, sansCompte) => fins.push([id, etape, ok, err.code, sansCompte]) };
    const c = vm.createContext({
      window: { _supaReal: true, tel }, tel, MY_UID: 'a', RSVP_LABELS: { going: 'oui', maybe: 'peut-être' },
      state: { user: { eventRsvp: {}, joinedEvents: [] }, seed: { events: [ev] } },
      _findCanonicalEvent: () => ev, _eventIsCancelled: () => false, _eventIsFull: () => false,
      _canManageEvent: () => false, requireAdmission: async () => true,
      _patchEventCardJoin() {}, _refreshEventDetailIfOpen() {}, saveState: () => effets.push('sauvegarde'),
      toast: () => effets.push('toast'), irlFunnelTrackJoin: () => effets.push('funnel'),
      supaLeaveEvent: suspendre, _activiteEncoreLisible: suspendre,
      supaSetEventRsvp: (_id, _choix, resultat) => {
        if (cas !== 'relecture du refus') return suspendre();
        resultat.code = '42501';
        return false;
      },
    });
    const session = vm.runInContext(readFileSync(new URL('../../js/participation.js', import.meta.url), 'utf8') + '\npassioParticipation', c);
    vm.runInContext('let _vueRefusSortie=null; const _ecrituresRsvp=new Map();' +
      ['_suspendreLectureRefus', '_sortiePourParticipation', 'myRsvp', '_setMyRsvpLocal', '_ajusterCompteInscrits',
       '_etatParticipationAffiche', '_setEventRsvpUn', 'setEventRsvp'].map(fn).join('\n'), c);
    if (retrait) c._setMyRsvpLocal('e', 'going');
    const geste = c.setEventRsvp('e', retrait ? null : 'going');
    await depart;
    assert.equal(c.myRsvp('e'), retrait ? null : 'going', cas);
    assert.equal(ev.counts.going, retrait ? 1 : 2, cas);
    c.MY_UID = 'b';
    if (cas === 'état remplacé') c.state = { user: { eventRsvp: { e: 'maybe' }, joinedEvents: ['e'] } };
    if (cas === 'nouvel utilisateur') c.state.user = { eventRsvp: { e: 'going' }, joinedEvents: ['e'] };
    if (cas === 'nouveau geste') {
      // L'authentification renouvelle la session avant le premier clic du nouveau compte.
      session();
      assert.equal(c.myRsvp('e'), null);
      assert.equal(ev.counts.going, 1);
      assert.deepEqual([...ev.attendees], ['orga']);
      c._setMyRsvpLocal('e', 'going');
      ev.attendees.push('b');
      ev.counts.going++;
    }
    terminer(true);
    await geste;
    assert.deepEqual(fins, [['geste-a', 'saved', false, 'session', true]], cas);
    assert.equal(vm.runInContext('_ecrituresRsvp.size', c), 0, cas);
    assert.deepEqual(effets, cas === 'relecture du refus' ? ['funnel'] : [], cas);
    const choix = cas === 'état remplacé' ? 'maybe' : ['nouveau geste', 'nouvel utilisateur'].includes(cas) ? 'going' : null;
    assert.equal(c.myRsvp('e'), choix, cas);
    assert.deepEqual([...c.state.user.joinedEvents], choix ? ['e'] : [], cas);
    if (cas !== 'état remplacé') {
      const attendus = retrait ? ['orga', 'a'] : cas === 'nouveau geste' ? ['orga', 'b'] : ['orga'];
      assert.deepEqual([...ev.attendees], attendus, cas);
      assert.equal(ev.counts.going, attendus.length, cas);
    }
  }
});
test('la participation automatique en échec ne masque pas une lecture et une file périmée rend false', async () => {
  const c = vm.createContext({ MY_UID: 'a', state: { user: {} }, supaSetEventRsvp: async () => false });
  const session = vm.runInContext(readFileSync(new URL('../../js/participation.js', import.meta.url), 'utf8') + '\npassioParticipation', c);
  vm.runInContext(extraireFonction(readFileSync(new URL('../../js/app-08-ui-modals-tour.js', import.meta.url), 'utf8'), 'supaJoinEvent'), c);
  const s = session();
  const client = { from: () => client, select: () => client, eq: () => ({ data: [{ event_id: 'e', rsvp: 'maybe' }] }) };
  const lecture = await s.lire(client);
  assert.equal(await c.supaJoinEvent('e'), false);
  assert.equal(s.fusionner(lecture, false), true);
  assert.equal(c.state.user.eventRsvp.e, 'maybe');
  let finir;
  const premier = s.executer('e', () => new Promise(resolve => { finir = resolve; }));
  c.supaSetEventRsvp = async () => true;
  const enAttente = c.supaJoinEvent('e');
  c.MY_UID = 'b';
  finir();
  await premier;
  assert.equal(await enAttente, false);
});
test('le refus efface la présence périmée, mais une lecture dépassée ne touche jamais une nouvelle inscription',async()=>{
 for(const cas of ['refus','réinscription','accord plus récent','compte changé','session remplacée','fiche fermée','erreur réseau']){
  let repondre, rsvp='waitlist';
  const ev={id:'e',attendees:['orga','moi'],counts:{going:2},fromSupabase:true,_accesPrive:true,address:'Lieu',contact:'Contact'};
  const c=vm.createContext({window:{_supaReal:true,_openEventDetailId:'e'},MY_UID:'moi',
   state:{seed:{events:[ev]}},_compteAuthReel:()=>true,_identiteDivergeDeLaSession:()=>false,_lireEtatRedemande:async()=>undefined,
   myRsvp:()=>rsvp,_setMyRsvpLocal:(id,v)=>{rsvp=v},saveState(){},_patchEventCardJoin(){},_refreshEventDetailIfOpen(){},
   supa:{rpc:()=>new Promise(resolve=>{repondre=resolve})},
   supaLireParticipants:async()=>({listesLues:true,comptesLus:true,attByEvent:{e:['orga']},maybeByEvent:{},
    waitByEvent:{},checkedByEvent:{},countsByEvent:{e:{going:1}}})});
  vm.runInContext(readFileSync(new URL('../../js/participation.js',import.meta.url),'utf8'),c);
  vm.runInContext("let _numeroLectureSorties=0; let _vueRefusSortie={id:'e',uid:'moi',lecture:0,refuse:false}; const _ecrituresRsvp=new Map();"
    +fn('_relireRefusFiche')+fn('_suspendreLectureRefus')+fn('_poserListesRelues'),c);
  const lecture=c._relireRefusFiche('e');
  if(cas==='réinscription'){c._suspendreLectureRefus('e','moi');rsvp='going';}
  if(cas==='accord plus récent'){
   vm.runInContext('passioParticipation().noterAcces(state.seed.events[0], ++_numeroLectureSorties)',c);
   rsvp='going';
  }
  if(cas==='session remplacée')vm.runInContext("MY_UID='autre'; passioParticipation(); MY_UID='moi'; passioParticipation();",c);
  if(cas==='compte changé') c._identiteDivergeDeLaSession=()=>true;
  if(cas==='fiche fermée') c.window._openEventDetailId=null;
  repondre(cas==='erreur réseau'?{error:{code:'offline'}}:{data:true});await lecture;
  assert.equal(vm.runInContext('_vueRefusSortie.refuse',c),cas==='refus',cas);
  assert.equal(rsvp,cas==='refus'?null:['réinscription','accord plus récent'].includes(cas)?'going':'waitlist',cas);
  assert.equal(ev.attendees.includes('moi'),cas!=='refus',cas);
  assert.deepEqual([ev._accesPrive,ev.address,ev.contact],cas==='refus'?[false,'','']:[true,'Lieu','Contact'],cas);
  assert.equal(ev.counts.going,cas==='refus'?1:2,cas);
 }
});
test('deux lectures du même refus réconcilient les participants même si la première réponse arrive en dernier',async()=>{
 const lectures=[];
 const ev={id:'e',attendees:['orga','moi'],counts:{going:2}};
 const c=vm.createContext({window:{_supaReal:true,_openEventDetailId:'e'},MY_UID:'moi',
  state:{seed:{events:[ev]}},_compteAuthReel:()=>true,_identiteDivergeDeLaSession:()=>false,_lireEtatRedemande:async()=>undefined,
  myRsvp:()=>null,_patchEventCardJoin(){},_refreshEventDetailIfOpen(){},
  supa:{rpc:async()=>({data:true})},supaLireParticipants:()=>new Promise(resolve=>lectures.push(resolve))});
 vm.runInContext(readFileSync(new URL('../../js/participation.js',import.meta.url),'utf8'),c);
 vm.runInContext("let _numeroLectureSorties=0; let _vueRefusSortie={id:'e',uid:'moi',lecture:0,refuse:false}; const _ecrituresRsvp=new Map();"
  +fn('_relireRefusFiche')+fn('_poserListesRelues'),c);
 const premier=c._relireRefusFiche('e');await new Promise(setImmediate);
 const second=c._relireRefusFiche('e');await new Promise(setImmediate);
 assert.equal(lectures.length,2);
 lectures[1]({listesLues:true,comptesLus:true,attByEvent:{e:['orga']},maybeByEvent:{},waitByEvent:{},
  checkedByEvent:{},countsByEvent:{e:{going:1}}});await second;
 lectures[0]({listesLues:false,comptesLus:false});await premier;
 assert.deepEqual(ev.attendees,['orga']);assert.equal(ev.counts.going,1);
});
test('la coorganisation suspendue ne produit ni mutation ni notification',async()=>{const t=contexte();vm.runInContext(fn('openEventCoOrganizers')+'\n'+fn('toggleEventCoOrganizer'),t.c);await t.c.toggleEventCoOrganizer('e','u');assert.match(t.messages[0],/consentement/);});
test('contrat SQL : transaction, fermeture des droits et compteur indépendant du blocage',()=>{assert.match(sql,/begin;[\s\S]*commit;/);const corps=sql.split('function public.participants_compte')[1].split('$f$;')[0];assert.doesNotMatch(corps,/is_blocked_with|blocks/);assert.match(sql,/revoke all on schema rencontres_prive from public, anon, authenticated/);assert.match(sql,/revoke all on all functions in schema rencontres_prive/);assert.match(sql,/rencontres_prive.accords v using/);assert.match(sql,/identifiant_activite_reserve/);});

test('la gestion distingue approuvé et attente, sans reproposer de valider un approuvé',async()=>{
 let html='';const t=contexte({MY_UID:'orga',userById:u=>({name:u}),escapeHtml:x=>x,escapeJsArg:x=>x,openModal:x=>html=x,supa:{rpc:async()=>({data:[{user_id:'attente',rsvp:'going',valide:false},{user_id:'confirme',rsvp:'going',valide:true}]})}});
 vm.runInContext(fn('openEventParticipantValidation'),t.c);await t.c.openEventParticipantValidation('e');
 // Une carte par personne (2026-11-23) : le nom, puis le statut ; la demande en attente se valide ou se refuse,
 // la personne validée ne se revalide pas et se retire.
 const carte=u=>html.split('data-uid="'+u+'"')[1].split('class="ev-valid-row"')[0];
 assert.match(carte('attente'),/>attente<\/div><div[^>]*>Demande en attente</);assert.match(carte('confirme'),/>confirme<\/div><div[^>]*>Validé/);
 assert.equal((html.match(/>Valider<\/button>/g)||[]).length,1);assert.match(carte('attente'),/>Valider<\/button>/);
 assert.match(carte('attente'),/>Refuser<\/button>/);assert.match(carte('confirme'),/>Retirer<\/button>/);assert.doesNotMatch(carte('confirme'),/>Valider</);
});
test('la personne touchée dans une notification passe en tête de la liste',async()=>{
 let html='';const t=contexte({MY_UID:'orga',userById:u=>({name:u}),escapeHtml:x=>x,escapeJsArg:x=>x,openModal:x=>html=x,supa:{rpc:async()=>({data:[{user_id:'a',rsvp:'going',valide:false},{user_id:'b',rsvp:'going',valide:true},{user_id:'c',rsvp:'going',valide:false}]})}});
 vm.runInContext(fn('openEventParticipantValidation'),t.c);await t.c.openEventParticipantValidation('e','b');
 assert.deepEqual([...html.matchAll(/data-uid="([^"]+)"/g)].map(m=>m[1]),['b','a','c']);
});
test('changer de compte pendant la lecture ne rouvre pas le panneau de validation', async () => {
 let terminer, ouvert = false;
 const t = contexte({ MY_UID: 'orga', openModal: () => { ouvert = true; },
   supa: { rpc: () => new Promise(resolve => { terminer = resolve; }) } });
 vm.runInContext(fn('openEventParticipantValidation'), t.c);
 const lecture = t.c.openEventParticipantValidation('e');
 t.c.MY_UID = 'autre';
 terminer({ data: [] });
 await lecture;
 assert.equal(ouvert, false);
});
test('is_conv_member préserve la garde de production sur autrui et le cas sans session',()=>{
 const corps=sql.split('function public.is_conv_member')[1].split('$f$;')[0];
 assert.match(corps,/_uid = auth.uid\(\)::text or auth.uid\(\) is null/);
 assert.match(corps,/m.conv_id = _conv_id and m.user_id = _uid/);
 assert.match(corps,/auth.uid\(\) is null or public.can_join_event_conversation/);
 assert.match(sql,/insert into rencontres_prive.coorganisations_anterieures[\s\S]*on conflict\(event_id\) do nothing/);
 assert.match(sql,/new.co_organizers := coalesce\(new.co_organizers/);
});

test('le nettoyage rejoué conserve les appartenances déjà approuvées',()=>{
 const nettoyage=sql.split('-- Fermer les appartenances héritées')[1].split('-- Tous les droits')[0];
 assert.match(nettoyage,/rencontres_prive.accords v using/);assert.match(nettoyage,/a.rsvp = 'going'/);
});

const clientSupa=readFileSync(new URL('../../js/app-08-ui-modals-tour.js',import.meta.url),'utf8');
function fonctionSupa(name){return extraireFonction(clientSupa,name);}
function creation(reponses={}){
 const appels=[];let miroir=0,sauve=0;const ev={id:'e',title:'Sortie'};
 const valeurs=[{}, {data:{id:'evgrp_e',created_by:'orga',is_group:true}},
   {data:{id:'e',conv_id:'evgrp_e'}}, {}, {data:{conv_id:'evgrp_e',user_id:'orga'}}];
 let numero=0;
 const supa={from(table){let action;const q={insert(){action='insert';return q},update(){action='update';return q},select(){action=action||'select';return q},eq(){return q},single(){return q},then(ok,ko){const i=numero++;appels.push(table+':'+action);return Promise.resolve(i in reponses ? reponses[i] : valeurs[i]).then(ok,ko)}};return q}};
 const c=vm.createContext({supa,MY_UID:'orga',window:{_supaReal:true},supaEnsureProfileExists:async()=>true,optionalCanonicalPassion:()=>null,
  _canManageEvent:()=>true,_ensureLocalEventConv:()=>miroir++,saveState:()=>sauve++});
 vm.runInContext(fonctionSupa('supaCreateEventConversation')+'\n'+fn('_joinEventConversation'),c);
 return {c,ev,appels,get miroir(){return miroir},get sauve(){return sauve}};
}
test('création du groupe : conversation prouvée, lien confirmé, créateur prouvé, puis état local',async()=>{
 const t=creation();assert.equal(await t.c._joinEventConversation(t.ev),true);
 assert.deepEqual(t.appels,['conversations:insert','conversations:select','events:update','conv_members:insert','conv_members:select']);
 assert.equal(t.ev.convId,'evgrp_e');assert.equal(t.miroir,1);assert.equal(t.sauve,1);
});
test('chaque échec du chemin de création interdit le succès et le miroir local',async()=>{
 for(let i=0;i<5;i++)for(const r of [undefined,{error:{code:'42501'}}]){
  const t=creation({[i]:r});assert.equal(await t.c._joinEventConversation(t.ev),false,`étape ${i}`);
  assert.equal(t.miroir,0);assert.equal(t.sauve,0);assert.equal(t.ev.convId,undefined);
 }
 for(const i of [1,2,4])for(const data of [null,{},[]]){
  const t=creation({[i]:{data}});assert.equal(await t.c._joinEventConversation(t.ev),false);assert.equal(t.miroir,0);
 }
});
test('les conflits ne valent succès que si les lectures prouvent les lignes attendues',async()=>{
 const t=creation({0:{error:{code:'23505'}},3:{error:{code:'23505'}}});
 assert.equal(await t.c._joinEventConversation(t.ev),true);
 const autre=creation({0:{error:{code:'23505'}},1:{data:{id:'evgrp_e',created_by:'tiers',is_group:true}}});
 assert.equal(await autre.c._joinEventConversation(autre.ev),false);assert.equal(autre.appels.length,2);
});

test('la création attend aussi la preuve du profil',async()=>{
 const t=creation();t.c.supaEnsureProfileExists=async()=>false;
 assert.equal(await t.c._joinEventConversation(t.ev),false);assert.equal(t.appels.length,0);assert.equal(t.miroir,0);
});

test('extraction builtin : accolades dans les templates et regex, fonction async entière',async()=>{
 const source='async function exemple(){\n const texte=`ligne\n} et ${"}"}`;\n const re=/[}]/;\n return [texte,re.test("}")];\n}\nfunction suivante(){throw Error("hors fonction")}';
 const c=vm.createContext({});vm.runInContext(extraireFonction(source,'exemple'),c);
 assert.deepEqual(Array.from(await c.exemple()),['ligne\n} et }',true]);
 assert.throws(()=>extraireFonction('function x(){\n','x'),/introuvable/);
 assert.throws(()=>extraireFonction('function x(){}\nfunction x(){}','x'),/unique/);
});

// Enquête 5004e39a (2026-12-19) : chaque inscription en attente de validation produisait un 403 sur conv_members.
// Mutation : retirer la ligne `_accordActivite(ev.id) === false` de _joinEventConversation → rougit (① et ⑤).
test('discussion : aucune demande d’entrée tant que l’organisation n’a pas validé',async()=>{
 async function jouer(rpc,gere=false,entre=true){
  let entrees=0,miroir=0,lectures=0;
  const c=vm.createContext({window:{_supaReal:true},supa:{rpc:async(n,a)=>{lectures++;assert.equal(n,'vient_a_activite');assert.equal(a.p_event_id,'e');return rpc();}},
   _canManageEvent:()=>gere,supaJoinEventConversation:async()=>{entrees++;return entre},_ensureLocalEventConv:()=>miroir++});
  vm.runInContext(fn('_accordActivite')+'\n'+fn('_joinEventConversation'),c);
  return {ok:await c._joinEventConversation({id:'e',convId:'evgrp_e'}),entrees,miroir,lectures};
 }
 assert.deepEqual(await jouer(()=>({data:false})),{ok:false,entrees:0,miroir:0,lectures:1},'① en attente : rien n’est demandé');
 assert.deepEqual(await jouer(()=>({data:true})),{ok:true,entrees:1,miroir:1,lectures:1},'② validé : on entre');
 assert.deepEqual(await jouer(()=>({data:true}),false,false),{ok:false,entrees:1,miroir:0,lectures:1},'③ validé mais refusé : le refus reste mesuré');
 assert.equal((await jouer(()=>({error:{code:'500'}}))).entrees,1,'④ lecture en panne : le serveur tranche');
 assert.equal((await jouer(()=>{throw Error('hors ligne')})).entrees,1,'④ bis');
 assert.deepEqual(await jouer(()=>({data:false}),true),{ok:true,entrees:1,miroir:1,lectures:0},'⑤ qui organise n’attend aucun accord');
});
