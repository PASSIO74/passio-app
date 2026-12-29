const {test,expect}=require('@playwright/test');
const {localMediaServer}=require('./medias-proteges-local.cjs');
const {sansDonneesDistantes}=require('./app-helper');
// ISOLATION: fixture HTTP loopback dediee, aucune app complete ni Supabase distant ; vrai SW/namespace/handler.
// La garde standard protège aussi les onglets/frames et un départ de page imprévu.
test.beforeEach(async({page})=>{await sansDonneesDistantes(page);});
test.describe('medias proteges client synthetique',()=>{
  let srv;
  test.beforeEach(async({context,page})=>{
    srv=await localMediaServer({wrongClient:process.env.PASSIO_MEDIA_MUTANT==='wrong-client'});
    await context.route('**/*',route=>new URL(route.request().url()).origin===srv.origin?route.continue():route.abort());
    await page.goto(srv.origin);await page.evaluate(()=>startWorker());
    await page.evaluate(id=>login(id),srv.A);
  });
  test.afterEach(async()=>{await srv.close();});
  const path=(id,kind='private')=>`/private-media/posts/${kind}/${id}/original`;

  test('HEAD exact client, POST Range et image Blob, GET ferme sans cache',async({page})=>{
    const target=await page.evaluate(reference=>urlMediaDirecte(reference),'https://media.passio.invalid'+path(srv.A));
    expect(target).toBe(srv.origin+path(srv.A));
    const result=await page.evaluate(async url=>{
      const headers=await fetch(url,{method:'HEAD',headers:{'X-Passio-Media-Read':'1'}});
      async function range(value){return passioMediaProteges.avecSession(c=>fetch(url,{method:'POST',headers:{...c.headers,'X-Passio-Media-Read':'1',Range:value},signal:c.signal,cache:'no-store',credentials:'omit'}));}
      const partial=await range('bytes=1-3'),bad=await range('bytes=999-'),closed=await fetch(url);
      const image=document.createElement('img');
      const loaded=new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(new Error('fixture_image_timeout')),5000),observer=new MutationObserver(()=>{if(image.src.startsWith('blob:'))image.decode().then(()=>{clearTimeout(timer);observer.disconnect();resolve();},reject);});observer.observe(image,{attributes:true,attributeFilter:['src']});});
      passioMediaProteges.poserImage(image,url);document.querySelector('#content').append(image);await loaded;
      const keys=await caches.keys(),cached=[];for(const key of keys)cached.push(...(await (await caches.open(key)).keys()).map(r=>r.url));
      return {head:headers.status,headBytes:(await headers.arrayBuffer()).byteLength,range:partial.status,bytes:(await partial.arrayBuffer()).byteLength,bad:bad.status,image:image.naturalWidth,blob:image.src.startsWith('blob:'),get:closed.status,cached:cached.filter(u=>u.includes('/private-media/'))};
    },target);
    expect(result).toEqual({head:200,headBytes:0,range:206,bytes:3,bad:416,image:1,blob:true,get:405,cached:[]});
    expect(srv.events.filter(e=>e.kind==='authorize').every(e=>e.subject==='A')).toBe(true);
  });

  // 2026-12-12 (fluidité) : la fonction du courtier s'endort entre deux visites ; l'app la réveille au chargement.
  test('reveil du courtier : UNE demande de capacites au chargement, sans jeton ; coupee par le drapeau',async({page})=>{
    const vus=[];page.on('request',r=>{const u=new URL(r.url());if(u.pathname==='/private-media/capabilities')vus.push({m:r.method(),auth:r.headers()['authorization']||null,lu:r.headers()['x-passio-media-read']||null});});
    await page.reload();await page.evaluate(()=>startWorker());
    await expect.poll(()=>vus.length).toBe(1);
    expect(vus[0]).toEqual({m:'POST',auth:null,lu:'1'});
    // Aucune lecture ni autorisation n'en découle, et rien n'est rejoué ensuite.
    await page.waitForTimeout(400);expect(vus.length).toBe(1);
    expect(srv.events.filter(e=>e.kind==='authorize'||e.kind==='bytes').length).toBe(0);
    vus.length=0;await page.evaluate(()=>localStorage.setItem('passio_ui_reveil_medias','0'));
    await page.reload();await page.evaluate(()=>startWorker());await page.waitForTimeout(500);
    expect(vus.length).toBe(0);
  });
  // Contre-revue du 2026-12-12 : chaque coupure est éprouvée SEULE (le drapeau local étant levé), et le témoin repart.
  for(const [nom,pose] of [['window.PASSIO_REVEIL_MEDIAS=false',()=>{window.PASSIO_REVEIL_MEDIAS=false;}],['hors ligne',()=>{Object.defineProperty(Navigator.prototype,'onLine',{get:()=>false,configurable:true});}],['delestage',()=>{window.__delestageNiveau=()=>1;}]]){
    test('reveil du courtier : rien ne part — '+nom,async({browser})=>{
      const compter=async(script)=>{const ctx=await browser.newContext(),p=await ctx.newPage(),vus=[];await sansDonneesDistantes(p);
        await ctx.route('**/*',route=>new URL(route.request().url()).origin===srv.origin?route.continue():route.abort());
        p.on('request',r=>{if(new URL(r.url()).pathname==='/private-media/capabilities')vus.push(r.method());});
        if(script)await p.addInitScript(script);
        await p.goto(srv.origin);await p.evaluate(()=>startWorker());await p.waitForTimeout(600);await ctx.close();return vus.length;};
      expect(await compter(null)).toBe(1); // témoin : sans la coupure, le réveil part bien dans ce montage
      expect(await compter(pose)).toBe(0);
    });
  }

  test('A retarde puis B, logout, iframe et navigation directe fermes',async({context,page})=>{
    await page.evaluate(url=>{suspendSession();window.pending=passioMediaProteges.charger(url,'image').then(()=>true,()=>false);},path(srv.A));
    await page.waitForFunction(()=>held);
    await page.evaluate(id=>{login(id);releaseSession();},srv.B);
    expect(await page.evaluate(()=>pending)).toBe(false);expect(srv.events.filter(e=>e.kind==='authorize'||e.kind==='bytes').length).toBe(0);
    expect(await page.evaluate(async url=>{try{await passioMediaProteges.charger(url,'image');return true;}catch(_){return false;}},path(srv.A))).toBe(false);
    await page.evaluate(()=>login(null));
    expect(await page.evaluate(async url=>{try{await passioMediaProteges.charger(url,'image');return true;}catch(_){return false;}},path(srv.A))).toBe(false);
    expect(await page.evaluate(async url=>{try{await passioMediaProteges.charger(url,'image');return true;}catch(_){return false;}},path(srv.A,'public'))).toBe(true);
    const frame=await page.evaluateHandle(()=>{const f=document.createElement('iframe');f.src='/?inside=1';document.body.append(f);return f;});
    const iframe=await (await frame.asElement()).contentFrame();await iframe.waitForLoadState();
    expect(await iframe.evaluate(async url=>(await fetch(url,{method:'HEAD',headers:{'X-Passio-Media-Read':'1'}})).status,path(srv.A))).toBe(401);
    const direct=await context.newPage();
    const [response]=await Promise.all([direct.waitForResponse(r=>r.url()===srv.origin+path(srv.A)),direct.goto(srv.origin+path(srv.A)).catch(error=>{if(!/Download is starting/.test(error.message))throw error;})]);
    expect(response.status()).toBe(405);
  });

  test('deux onglets epochs identiques restent isoles',async({context,page})=>{
    await page.goto(srv.origin+'/?donor=1');await page.evaluate(id=>login(id),srv.A);
    const other=await context.newPage();await other.goto(srv.origin);await other.evaluate(id=>login(id),srv.B);
    expect(await other.evaluate(async url=>(await fetch(url,{method:'HEAD',headers:{'X-Passio-Media-Read':'1'}})).status,path(srv.A))).toBe(404);
    expect(await page.evaluate(async url=>(await fetch(url,{method:'HEAD',headers:{'X-Passio-Media-Read':'1'}})).status,path(srv.A))).toBe(200);
    expect(await other.evaluate(async url=>(await fetch(url,{method:'HEAD',headers:{'X-Passio-Media-Read':'1'}})).status,path(srv.B))).toBe(200);
  });

  test("Miniature expirée · ne conserver que la couverture encore utilisée à la une", async ({page}) => {
    const constat = await page.evaluate(async id => {
      const chemin = "/private-media/stories/bulle/" + id + "/original";
      const p = passioMediaProteges, el = document.createElement("img");
      const b = document.createElement("button");
      b.className = "une-bulle"; el.width = 48; el.height = 48; b.append(el); document.body.append(b);
      const blob = await p.charger(chemin, "image", el);
      el.src = blob;
      p.oublierImagesStory("bulle", true);
      const reste = el.src === blob && p.etat().imageBytes > 0;
      b.remove();
      p.oublierImagesStory("bulle", true);
      let revoquee = false;
      try { await fetch(blob); } catch { revoquee = true; }
      return { reste, revoquee, memoire: p.etat().imageBytes };
    }, srv.A);
    expect(constat).toEqual({reste:true, revoquee:true, memoire:0});
  });

  test("Expiration de story · retrait ciblé de la vidéo et de l’image en vol, relecture fraîche possible", async ({page}) => {
    const resultat = await page.evaluate(async id => {
      const chemin = type => "/private-media/stories/" + type + "/" + id + "/original";
      const p = passioMediaProteges;
      const image = p.route(chemin("photo")), el = document.createElement("video");
      document.querySelector("#content").append(el);
      const blob = await p.charger(chemin("video"), "media", el);
      el.src = blob;
      const avant = p.etat().mediaResident;
      p.oublierImagesStory("autre");
      const conserve = p.etat().mediaResident;
      p.oublierImagesStory("video");
      let revoque = false;
      try { await fetch(blob); } catch { revoque = true; }
      const retire = !el.getAttribute("src") && !p.etat().mediaResident;
      const originale = window.fetch;
      let arrivee, rendre;
      const attente = new Promise(resolve => { arrivee = resolve; });
      const pause = new Promise(resolve => { rendre = resolve; });
      window.fetch = async (...args) => {
        const reponse = await originale(...args);
        if (args[0] === image) { arrivee(); await pause; }
        return reponse;
      };
      const tardive = p.charger(image, "image").then(() => true, () => false);
      try {
        await Promise.race([attente, tardive.then(() => { throw new Error("réponse non interceptée"); })]);
        p.oublierImagesStory("photo");
      } finally { window.fetch = originale; rendre(); }
      const revenue = await tardive, memoire = p.etat().imageBytes;
      const relue = await p.charger(image, "image");
      return { avant, conserve, revoque, retire, revenue, memoire, nouvelle: relue.startsWith("blob:") };
    }, srv.A);
    expect(resultat).toEqual({avant:true,conserve:true,revoque:true,retire:true,revenue:false,memoire:0,nouvelle:true});
  });

  test('video passe par Blob authentifie et seule residence est revoquee',async({page,browserName})=>{
    const result=await page.evaluate(async({url,id,decode})=>{
      const video=document.createElement('video');video.controls=true;document.querySelector('#content').append(video);
      const blob=await passioMediaProteges.charger(url,'media',video);video.src=blob;
      const bytes=(await (await fetch(blob)).arrayBuffer()).byteLength;
      let dimensions=null;if(decode){video.muted=true;await video.play();dimensions=[video.videoWidth,video.videoHeight];video.pause();}
      const before=passioMediaProteges.etat();login(id);
      let revoked=false;try{await fetch(blob);}catch(_){revoked=true;}
      return {bytes,before:before.mediaResident,after:passioMediaProteges.etat().mediaResident,revoked,cleared:!video.getAttribute('src'),dimensions};
    },{url:path(srv.A,'video'),id:srv.B,decode:browserName==='chromium'});
    // WebKit Windows : transport teste, codec/iOS restent une reserve explicite.
    expect(result).toEqual({bytes:srv.videoBytes,before:true,after:false,revoked:true,cleared:true,dimensions:browserName==='chromium'?[160,90]:null});
  });

  // 2026-12-12 — CACHE DES PHOTOS PUBLIQUES (amendement de l'ADR-014). Une photo qu'un visiteur
  // sans compte peut lire est gardée sur l'appareil ; elle est peinte aussitôt, PROVISOIRE, et la
  // lecture du compte la confirme sur un octet — ou la retire.
  test.describe('cache des photos publiques',()=>{
    const v=(id,kind)=>`/private-media/posts/${kind}/${id}/v720`;
    const poser=(page,url,id)=>page.evaluate(([url,id])=>{const i=document.createElement('img');i.id=id;i.style.cssText='width:40px;height:40px';passioMediaProteges.poserImage(i,url);document.querySelector('#content').append(i);},[url,id]);
    const peinte=(page,id)=>page.waitForFunction(id=>{const i=document.getElementById(id);return i&&i.src.startsWith('blob:');},id);
    const etat=page=>page.evaluate(()=>passioMediaProteges.cachePhotos.etat());
    const suivre=(page,chemin)=>{const vus=[];page.on('request',r=>{if(new URL(r.url()).pathname===chemin)vus.push({auth:r.headers()['authorization']||null,range:r.headers()['range']||null});});return vus;};
    const relancer=async(page,id)=>{await page.reload();await page.evaluate(()=>startWorker());await page.evaluate(id=>login(id),id);};
    const vide=page=>expect.poll(async()=>(await etat(page)).enAttente,{timeout:10000}).toBe(0);
    const compte=(page,magasin)=>page.evaluate(magasin=>new Promise(ok=>{const r=indexedDB.open('passio_photos_publiques_v1');r.onsuccess=()=>{const db=r.result;if(!db.objectStoreNames.contains(magasin)){db.close();ok(-1);return;}const q=db.transaction(magasin).objectStore(magasin).count();q.onsuccess=()=>{db.close();ok(q.result);};};}),magasin);
    const garder=async(page,srv)=>{await poser(page,v(srv.A,'public'),'pub');await peinte(page,'pub');await expect.poll(async()=>(await etat(page)).posees,{timeout:8000}).toBe(1);};

    for (const partage of [false,true]) test('défilement pendant la consultation du cache '+(partage?'avec une seconde carte visible':'sans autre cible'),async({page})=>{
      const url=v(srv.A,'public'),vus=suivre(page,url);
      // Reproduire le défilement au point précis où la lecture IndexedDB est partie.
      await page.evaluate(({url,partage})=>{
        const get=IDBObjectStore.prototype.get;
        IDBObjectStore.prototype.get=function(k){
          const req=get.call(this,k);
          if(k===location.origin+url&&this.name==='images'){
            IDBObjectStore.prototype.get=get;
            document.querySelector('#premiere').style.transform='translateY(20000px)';
            window.decalee=true;
          }
          return req;
        };
        for(const id of partage?['premiere','seconde']:['premiere']){
          const i=document.createElement('img');i.id=id;i.style.cssText='width:40px;height:40px';
          passioMediaProteges.poserImage(i,url);document.querySelector('#content').append(i);
        }
      },{url,partage});
      await page.waitForFunction(()=>window.decalee&&!document.querySelector('#premiere')._pmpChargements?.src);
      if(partage)await peinte(page,'seconde');
      expect(vus.filter(x=>!x.range)).toHaveLength(partage?1:0);
      expect(await page.locator('#premiere').evaluate(i=>[i.getAttribute('aria-label'),i._pmpEssais?.src||0])).toEqual([null,0]);
      await page.locator('#premiere').evaluate(i=>{i.style.transform='';document.dispatchEvent(new Event('scroll'));});
      await peinte(page,'premiere');
      expect(vus.filter(x=>!x.range)).toHaveLength(1);
    });

    test('gardee apres preuve SANS jeton, repeinte sans retelechargement, confirmee par le compte ; jamais une privee ni un original',async({page})=>{
      const vus=suivre(page,v(srv.A,'public')),jeton=await page.evaluate(async()=>(await supa.auth.getSession()).data.session.access_token);
      await poser(page,v(srv.A,'private'),'priv');await poser(page,`/private-media/posts/public/${srv.A}/original`,'orig');await poser(page,`/private-media/stories/public/${srv.A}/v720`,'story');
      await peinte(page,'priv');await peinte(page,'orig');await peinte(page,'story');await garder(page,srv);
      // La lecture du compte, puis la PREUVE : même chemin, un octet, aucun jeton.
      expect(vus).toEqual([{auth:'Bearer '+jeton,range:null},{auth:null,range:'bytes=0-0'}]);
      await vide(page);
      // La privée a été proposée, sa preuve refusée ; ni l'original ni la story n'ont été proposés.
      expect(await etat(page)).toMatchObject({posees:1,preuves:2,peintes:0});
      // Nouvelle visite : peinte depuis l'appareil, puis confirmée par le compte sur UN octet.
      vus.length=0;srv.events.length=0;await relancer(page,srv.A);
      await poser(page,v(srv.A,'public'),'pub');await poser(page,v(srv.A,'private'),'priv');await peinte(page,'pub');await peinte(page,'priv');
      // Le refus de preuve de la privée est retenu : aucune preuve ne repart pour elle.
      await vide(page);expect((await etat(page)).preuves).toBe(0);
      await expect.poll(async()=>(await etat(page)).confirmees).toBe(1);
      expect(await etat(page)).toMatchObject({peintes:1,retirees:0});
      expect(vus).toEqual([{auth:'Bearer '+jeton,range:'bytes=0-0'}]);
      expect(await page.locator('#pub').evaluate(i=>i.decode().then(()=>i.naturalWidth))).toBe(1);
      // La privée, elle, a été retéléchargée en entier ; rien dans le Cache API.
      expect(srv.events.filter(e=>e.kind==='bytes').map(e=>e.bytes).sort()).toEqual([1,42]);
      expect(await page.evaluate(async()=>{const o=[];for(const k of await caches.keys())o.push(...(await (await caches.open(k)).keys()).map(r=>r.url));return o.filter(u=>u.includes('/private-media/'));})).toEqual([]);
    });

    test('un visiteur prouve en lisant : aucune demande de plus ; un autre compte confirme avec SON jeton',async({page})=>{
      await relancer(page,null);const vus=suivre(page,v(srv.A,'public'));
      await garder(page,srv);expect(vus).toEqual([{auth:null,range:null}]);
      vus.length=0;await relancer(page,srv.B);const jetonB=await page.evaluate(async()=>(await supa.auth.getSession()).data.session.access_token);
      await poser(page,v(srv.A,'public'),'pub');await peinte(page,'pub');
      await expect.poll(async()=>(await etat(page)).confirmees).toBe(1);
      expect(vus).toEqual([{auth:'Bearer '+jetonB,range:'bytes=0-0'}]);
    });

    test('confirmation refusee : la photo est RETIREE et oubliee, le chemin ordinaire reprend la main',async({page})=>{
      await garder(page,srv);await relancer(page,srv.A);
      // Le serveur ne laisse plus lire ce compte (suppression, passage en privé, blocage).
      let refus=0;await page.route('**'+v(srv.A,'public'),route=>{refus++;route.fulfill({status:404,headers:{'Cache-Control':'private, no-store'},body:''});});
      await poser(page,v(srv.A,'public'),'pub');
      await expect.poll(async()=>(await etat(page)).retirees).toBe(1);
      await expect.poll(()=>refus).toBeGreaterThanOrEqual(2); // la confirmation, puis la lecture ordinaire — refusée elle aussi
      expect(String(await page.locator('#pub').getAttribute('src'))).not.toMatch(/^blob:/);
      expect(await page.evaluate(()=>passioMediaProteges.etat().imageBytes)).toBe(0);
      // Oubliée pour de bon : la visite suivante la retélécharge en entier, rien n'est peint d'avance.
      await page.unroute('**'+v(srv.A,'public'));await relancer(page,srv.A);const vus=suivre(page,v(srv.A,'public'));
      await poser(page,v(srv.A,'public'),'pub');await peinte(page,'pub');
      expect(vus[0].range).toBeNull();expect((await etat(page)).peintes).toBe(0);
    });

    test('confirmation sans reponse (panne) : la photo est retiree aussi, mais reste gardee pour la prochaine visite',async({page})=>{
      await garder(page,srv);await relancer(page,srv.A);
      await page.route('**'+v(srv.A,'public'),route=>route.abort());
      await poser(page,v(srv.A,'public'),'pub');
      await expect.poll(async()=>(await etat(page)).retirees).toBe(1);
      expect(String(await page.locator('#pub').getAttribute('src'))).not.toMatch(/^blob:/);
      await page.unroute('**'+v(srv.A,'public'));await relancer(page,srv.A);
      await poser(page,v(srv.A,'public'),'pub');await peinte(page,'pub');
      await expect.poll(async()=>(await etat(page)).confirmees).toBe(1);
    });

    test('publication supprimee, coupure, lectures fermees : plus rien sur l appareil',async({page})=>{
      const reste=()=>page.evaluate(()=>new Promise(ok=>{const r=indexedDB.open('passio_photos_publiques_v1');r.onsuccess=()=>{const db=r.result;if(!db.objectStoreNames.contains('images')){db.close();ok(-1);return;}const q=db.transaction('images').objectStore('images').count();q.onsuccess=()=>{db.close();ok(q.result);};};}));
      await garder(page,srv);expect(await reste()).toBe(1);
      await page.evaluate(()=>passioMediaProteges.cachePhotos.oublierPublication('autre'));expect(await reste()).toBe(1); // témoin
      await page.evaluate(()=>passioMediaProteges.cachePhotos.oublierPublication('public'));expect(await reste()).toBe(0);
      await relancer(page,srv.A);await garder(page,srv);expect(await reste()).toBe(1);
      await page.evaluate(()=>window.dispatchEvent(new CustomEvent('passio:medias-proteges',{detail:{actif:false}})));
      await expect.poll(reste).toBe(0);
      await relancer(page,srv.A);await garder(page,srv);
      // Coupure : la base est effacée au chargement, et rien n'y revient.
      await page.evaluate(()=>localStorage.setItem('passio_ui_cache_photos','0'));await relancer(page,srv.A);
      await expect.poll(async()=>(await page.evaluate(()=>indexedDB.databases())).some(d=>d.name==='passio_photos_publiques_v1')).toBe(false);
      await poser(page,v(srv.A,'public'),'pub');await peinte(page,'pub');await page.waitForTimeout(2200);
      expect(await etat(page)).toMatchObject({posees:0,preuves:0,peintes:0});
      // Coupée, une suppression ne recrée pas la base.
      await page.evaluate(()=>passioMediaProteges.cachePhotos.oublierPublication('public'));
      expect((await page.evaluate(()=>indexedDB.databases())).some(d=>d.name==='passio_photos_publiques_v1')).toBe(false);
    });

    for(const [nom,pose,gardeLaBase] of [['window.PASSIO_CACHE_PHOTOS=false',()=>{window.PASSIO_CACHE_PHOTOS=false;},false],['hors ligne',()=>{Object.defineProperty(Navigator.prototype,'onLine',{get:()=>false,configurable:true});},true]]){
      test('rien n est peint depuis l appareil — '+nom,async({page})=>{
        await garder(page,srv);await page.addInitScript(pose);await relancer(page,srv.A);const vus=suivre(page,v(srv.A,'public'));
        await poser(page,v(srv.A,'public'),'pub');await peinte(page,'pub');
        expect(vus[0].range).toBeNull();expect((await etat(page)).peintes).toBe(0);
        expect((await page.evaluate(()=>indexedDB.databases())).some(d=>d.name==='passio_photos_publiques_v1')).toBe(gardeLaBase);
      });
    }

    test('delestage : aucune preuve ne part ; sans lui, elle part',async({page})=>{
      await page.evaluate(()=>{window.__delestageNiveau=()=>1;});
      await poser(page,v(srv.A,'public'),'pub');await peinte(page,'pub');await vide(page);
      expect(await etat(page)).toMatchObject({posees:0,preuves:0});
      await page.evaluate(()=>{window.__delestageNiveau=()=>0;});await relancer(page,srv.A);await garder(page,srv);
    });

    test('effacement PENDANT la preuve : la photo n est pas reposee apres coup',async({page})=>{
      let lacher;const porte=new Promise(r=>lacher=r);let tenue=0;
      await page.route('**'+v(srv.A,'public'),async route=>{if(!route.request().headers()['authorization']){tenue++;await porte;}await route.continue();});
      await poser(page,v(srv.A,'public'),'pub');await peinte(page,'pub');
      await expect.poll(()=>tenue,{timeout:8000}).toBe(1);
      await page.evaluate(()=>passioMediaProteges.cachePhotos.oublierPublication('public'));
      lacher();await vide(page);await page.waitForTimeout(300);
      expect(await etat(page)).toMatchObject({posees:0,preuves:1});expect(await compte(page,'images')).toBe(0);
    });

    test('bornes : la 81e photo evince la plus ancienne',async({page})=>{
      await garder(page,srv);
      await page.evaluate(()=>new Promise(ok=>{const r=indexedDB.open('passio_photos_publiques_v1');r.onsuccess=()=>{const db=r.result,tx=db.transaction(['images','meta'],'readwrite');
        for(let i=0;i<79;i++){const path='/private-media/posts/p'+i+'/00000000-0000-4000-8000-000000000001/v720';tx.objectStore('images').put({path,octets:new ArrayBuffer(8),type:'image/gif'});tx.objectStore('meta').put({path,pose:Date.now(),vu:i+1,octets:8});}
        tx.oncomplete=()=>{db.close();ok();};};}));
      expect(await compte(page,'images')).toBe(80);
      await poser(page,`/private-media/posts/public/${srv.B}/v720`,'pub2');await peinte(page,'pub2');
      await expect.poll(async()=>(await etat(page)).posees,{timeout:8000}).toBe(2);
      expect(await compte(page,'images')).toBe(80);expect(await compte(page,'meta')).toBe(80);
      // La plus anciennement vue (p0) est partie ; la suivante est restée.
      expect(await page.evaluate(()=>new Promise(ok=>{const r=indexedDB.open('passio_photos_publiques_v1');r.onsuccess=()=>{const db=r.result,q=db.transaction('meta').objectStore('meta').getAllKeys();q.onsuccess=()=>{db.close();ok([q.result.some(k=>k.includes('/p0/')),q.result.some(k=>k.includes('/p1/'))]);};};}))).toEqual([false,true]);
    });

    // Contre-revue d'attaque du 2026-12-12 : la visionneuse plein écran RECOPIE l'adresse blob hors des cibles du module.
    test('confirmation refusee : la visionneuse et toute copie de la photo provisoire partent aussi',async({page})=>{
      await garder(page,srv);await relancer(page,srv.A);
      let lacher;const porte=new Promise(r=>lacher=r);
      await page.route('**'+v(srv.A,'public'),async route=>{await porte;await route.fulfill({status:404,headers:{'Cache-Control':'private, no-store'},body:''});});
      await poser(page,v(srv.A,'public'),'pub');await peinte(page,'pub');
      await page.evaluate(()=>{const src=document.getElementById('pub').src,vis=document.createElement('div');vis.id='fullImgViewer';vis.innerHTML='<img id="_fiv_img"><a id="fiv_dl">Télécharger</a>';document.body.append(vis);vis.querySelector('img').src=src;vis.querySelector('a').href=src;const libre=document.createElement('img');libre.id='copie';libre.src=src;document.body.append(libre);});
      expect(await page.locator('#fullImgViewer').count()).toBe(1); // témoin : tant que rien n'est tranché, la visionneuse reste
      lacher();await expect.poll(async()=>(await etat(page)).retirees).toBe(1);
      expect(await page.locator('#fullImgViewer').count()).toBe(0);
      expect(await page.locator('#copie').getAttribute('src')).toBeNull();
      expect(String(await page.locator('#pub').getAttribute('src'))).not.toMatch(/^blob:/);
    });

    test('confirmation qui ne revient pas : retiree a l echeance de 5 s, puis plus rien n est peint depuis l appareil',async({page})=>{
      await garder(page,srv);await poser(page,`/private-media/posts/public/${srv.B}/v720`,'pub2');await peinte(page,'pub2');
      await expect.poll(async()=>(await etat(page)).posees,{timeout:8000}).toBe(2);await relancer(page,srv.A);
      // Le réseau « répond » (navigator.onLine vrai) mais rien ne revient jamais.
      await page.route('**/private-media/posts/public/**',()=>{});
      const t0=Date.now();await poser(page,v(srv.A,'public'),'pub');await poser(page,`/private-media/posts/public/${srv.B}/v720`,'pub2');
      await peinte(page,'pub');await peinte(page,'pub2');
      await expect.poll(async()=>(await etat(page)).retirees,{timeout:9000}).toBe(2);
      expect(Date.now()-t0).toBeLessThan(9000);
      expect(await etat(page)).toMatchObject({eteint:true,confirmees:0});
    });

    test('octets gardes d une autre taille que l objet servi : retires et effaces',async({page})=>{
      await garder(page,srv);
      await page.evaluate(()=>new Promise(ok=>{const r=indexedDB.open('passio_photos_publiques_v1');r.onsuccess=()=>{const db=r.result,tx=db.transaction('images','readwrite'),m=tx.objectStore('images'),q=m.getAll();q.onsuccess=()=>q.result.forEach(e=>{const b=new Uint8Array(e.octets.byteLength+1);b.set(new Uint8Array(e.octets));e.octets=b.buffer;m.put(e);});tx.oncomplete=()=>{db.close();ok();};};}));
      await relancer(page,srv.A);await poser(page,v(srv.A,'public'),'pub');
      await expect.poll(async()=>(await etat(page)).retirees).toBe(1);
      await expect.poll(()=>compte(page,'images')).toBe(0);
      await peinte(page,'pub'); // le chemin ordinaire a repris : la vraie photo
    });

    test('refus retenu sans trace lisible ; ce qui a plus de trois jours part au balayage',async({page})=>{
      await poser(page,v(srv.A,'private'),'priv');await peinte(page,'priv');await garder(page,srv);await vide(page);
      const cles=()=>page.evaluate(()=>new Promise(ok=>{const r=indexedDB.open('passio_photos_publiques_v1');r.onsuccess=()=>{const db=r.result,q=db.transaction('meta').objectStore('meta').getAllKeys();q.onsuccess=()=>{db.close();ok(q.result);};};}));
      await expect.poll(async()=>(await cles()).length).toBe(2);
      const k=await cles();expect(k.filter(x=>/^non:[0-9a-f]{64}$/.test(x)).length).toBe(1);expect(k.some(x=>x.includes('/private/'))).toBe(false);
      await page.evaluate(()=>new Promise(ok=>{const r=indexedDB.open('passio_photos_publiques_v1');r.onsuccess=()=>{const db=r.result,tx=db.transaction('meta','readwrite'),m=tx.objectStore('meta'),q=m.getAll();q.onsuccess=()=>q.result.forEach(e=>{e.pose=Date.now()-4*86400000;m.put(e);});tx.oncomplete=()=>{db.close();ok();};};}));
      await page.evaluate(()=>passioMediaProteges.cachePhotos.balayer());
      expect(await compte(page,'meta')).toBe(0);expect(await compte(page,'images')).toBe(0);
    });

    test('base qui ne repond pas : l image s affiche quand meme par le reseau, le cache s eteint',async({page})=>{
      await page.addInitScript(()=>{IDBFactory.prototype.open=function(){return {};};});await relancer(page,srv.A);
      for(let i=0;i<6;i++)await poser(page,`/private-media/posts/q${i}/${srv.A}/v720`,'q'+i);
      for(let i=0;i<6;i++)await peinte(page,'q'+i);
      expect((await etat(page)).eteint).toBe(true);
    });

    test('une entree trop vieille n est pas peinte',async({page})=>{
      await garder(page,srv);
      await page.evaluate(()=>new Promise(ok=>{const r=indexedDB.open('passio_photos_publiques_v1');r.onsuccess=()=>{const db=r.result,tx=db.transaction('meta','readwrite'),s=tx.objectStore('meta'),q=s.getAll();q.onsuccess=()=>q.result.forEach(m=>{m.pose=Date.now()-4*86400000;s.put(m);});tx.oncomplete=()=>{db.close();ok();};};}));
      await relancer(page,srv.A);const vus=suivre(page,v(srv.A,'public'));
      await poser(page,v(srv.A,'public'),'pub');await peinte(page,'pub');
      expect(vus[0].range).toBeNull();expect((await etat(page)).peintes).toBe(0);
    });
  });

  test('image hors vue : zero requete avant intersection, puis Blob POST et purge',async({page})=>{
    await page.evaluate(url=>{const image=document.createElement('img');image.id='lazy-private';image.loading='lazy';image.style.cssText='position:absolute;top:4000px;width:100px;height:100px';passioMediaProteges.poserImage(image,url);document.querySelector('#content').append(image);},path(srv.A));
    await page.waitForFunction(()=>document.querySelector('#lazy-private').hasAttribute('data-pmp-epoch'));
    // Deux frames laissent IntersectionObserver decider, sans sleep reseau arbitraire.
    await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
    expect(srv.events.filter(e=>e.kind==='authorize'||e.kind==='bytes')).toEqual([]);
    await page.locator('#lazy-private').scrollIntoViewIfNeeded();
    await page.waitForFunction(()=>document.querySelector('#lazy-private').src.startsWith('blob:'));
    expect(await page.locator('#lazy-private').evaluate(image=>image.decode().then(()=>image.naturalWidth))).toBe(1);
    await page.evaluate(id=>login(id),srv.B);
    expect(await page.locator('#lazy-private').getAttribute('src')).toBeNull();
    expect(await page.evaluate(()=>passioMediaProteges.etat().imageBytes)).toBe(0);
  });

  // FLUIDITE 2026-12-11 : une photo protegee coute 0,7 a 2,5 s (courtier mesure en
  // production) et n'est gardee nulle part. Chargee seulement a l'ecran, la carte
  // restait vide sous les yeux : elle part maintenant moins d'un ecran en avance.
  test('image juste sous l ecran : chargee en avance sans defilement, y compris dans un conteneur defilant',async({page})=>{
    const haut=page.viewportSize().height;
    await page.evaluate(({url,haut})=>{
      const image=document.createElement('img');image.id='avance-page';image.style.cssText='position:absolute;top:'+(haut+250)+'px;width:100px;height:100px';
      passioMediaProteges.poserImage(image,url);document.querySelector('#content').append(image);
      // Le fil de l'application defile dans un conteneur (#appMain), pas dans la page.
      const boite=document.createElement('div');boite.id='boite';boite.style.cssText='position:absolute;top:0;left:150px;width:200px;height:300px;overflow:auto';
      const cale=document.createElement('div');cale.style.height='450px';
      const dedans=document.createElement('img');dedans.id='avance-boite';dedans.style.cssText='display:block;width:100px;height:100px';
      passioMediaProteges.poserImage(dedans,url.replace('/original','/v720'));boite.append(cale,dedans);document.querySelector('#content').append(boite);
    },{url:path(srv.A),haut});
    await page.waitForFunction(()=>['avance-page','avance-boite'].every(id=>document.getElementById(id).src.startsWith('blob:')));
    // Elles n'ont jamais ete a l'ecran : ni defilement de page, ni defilement de la boite.
    expect(await page.evaluate(()=>({page:scrollY,boite:document.getElementById('boite').scrollTop,
      sousEcran:document.getElementById('avance-page').getBoundingClientRect().top>innerHeight,
      sousBoite:document.getElementById('avance-boite').getBoundingClientRect().top>document.getElementById('boite').getBoundingClientRect().bottom}))).toEqual({page:0,boite:0,sousEcran:true,sousBoite:true});
  });

  // Contre-revue du 2026-12-11 : au-dela des 24 places du LRU, chaque rechargement evincait
  // une image proche, rechargee 150 ms plus tard par le passage d'avance — sans fin.
  test('plus d images proches que de places : le nombre de demandes est FINI',async({page})=>{
    await page.evaluate(id=>{
      for(let i=0;i<40;i++){const image=document.createElement('img');image.className='grille';image.style.cssText='display:inline-block;width:60px;height:60px';
        passioMediaProteges.poserImage(image,'/private-media/posts/g'+i+'/'+id+'/original');document.querySelector('#content').append(image);}
    },srv.A);
    const octets=()=>srv.events.filter(e=>e.kind==='bytes').length;
    await expect.poll(octets,{timeout:8000}).toBeGreaterThanOrEqual(40);
    await page.waitForTimeout(1200);const apres=octets();
    await page.waitForTimeout(1500);
    expect(octets()).toBe(apres);expect(apres).toBeLessThanOrEqual(44);
    expect(await page.evaluate(()=>passioMediaProteges.etat().images)).toBe(24);
  });

  test('echec passager du courtier : l image visible est redemandee seule, sans defilement',async({browser})=>{
    const context=await browser.newContext({serviceWorkers:'block'});
    try{
      let refus=1;
      await context.route('**/*',route=>{const r=route.request();
        if(new URL(r.url()).origin!==srv.origin)return route.abort();
        if(r.method()==='POST'&&r.url().includes('/private-media/posts/')&&refus>0){refus--;return route.abort('connectionreset');}
        return route.continue();});
      const page=await context.newPage();await page.goto(srv.origin);await page.evaluate(id=>login(id),srv.A);
      await page.evaluate(url=>{const img=document.createElement('img');img.id='reprise';img.style.cssText='width:100px;height:100px';passioMediaProteges.poserImage(img,url);document.querySelector('#content').append(img);},path(srv.A));
      await page.waitForFunction(()=>document.getElementById('reprise').getAttribute('aria-label')==='Média indisponible');
      await page.waitForFunction(()=>document.getElementById('reprise').src.startsWith('blob:'),null,{timeout:8000});
      expect(await page.evaluate(()=>document.getElementById('reprise').getAttribute('aria-label'))).toBeNull();
      expect(srv.events.filter(e=>e.kind==='bytes').length).toBe(1);
      // Un média REFUSÉ pour de bon n'est pas martelé : la demande et deux reprises, pas une de plus,
      // même en défilant (le passage d'avance, lui, ne redemande jamais un visuel en échec).
      refus=Infinity;let demandes=0;page.on('request',r=>{if(r.method()==='POST'&&r.url().includes('/posts/refuse/'))demandes++;});
      await page.evaluate(url=>{const img=document.createElement('img');img.id='refuse';img.style.cssText='width:100px;height:100px';passioMediaProteges.poserImage(img,url);document.querySelector('#content').append(img);
        const cale=document.createElement('div');cale.style.height='3000px';document.querySelector('#content').append(cale);},path(srv.A,'refuse'));
      for(let i=0;i<12;i++){await page.evaluate(i=>scrollTo(0,i%2?40:0),i);await page.waitForTimeout(600);}
      expect(demandes).toBe(3);
    }finally{await context.close();}
  });

  test('meme image sur deux surfaces visibles : un seul flux et deux images conservees',async({page})=>{
    await page.evaluate(url=>{
      for(const id of ['image-fil','image-fiche']){
        const image=document.createElement('img');image.id=id;image.style.cssText='width:100px;height:100px';
        passioMediaProteges.poserImage(image,url);document.querySelector('#content').append(image);
      }
    },path(srv.A));
    await page.waitForFunction(()=>['image-fil','image-fiche'].every(id=>document.getElementById(id).src.startsWith('blob:')));
    const images=await page.evaluate(async()=>Promise.all(['image-fil','image-fiche'].map(async id=>{
      const image=document.getElementById(id);await image.decode();return {src:image.src,width:image.naturalWidth};
    })));
    expect(images[0].width).toBe(1);expect(images[1]).toEqual(images[0]);
    // Le réveil de l'onglet ne doit pas provoquer un calcul de mise en page
    // pour chaque image déjà chargée.
    expect(await page.evaluate(()=>{
      let mesures=0;
      const image=document.getElementById('image-fil');
      const rect=image.getBoundingClientRect;
      image.getBoundingClientRect=function(){mesures++;return rect.call(this);};
      document.dispatchEvent(new Event('visibilitychange'));
      delete image.getBoundingClientRect;
      return mesures;
    })).toBe(0);
    expect(srv.events.filter(e=>e.kind==='bytes').length).toBe(1);
    await page.evaluate(id=>login(id),srv.B);
    expect(await page.locator('#image-fil').getAttribute('src')).toBeNull();
    expect(await page.locator('#image-fiche').getAttribute('src')).toBeNull();
  });

  test('photo du fil : le repeint réutilise la même image et le changement de compte la retire', async ({page}) => {
    const url = path(srv.A);
    await page.evaluate(url => {
      document.querySelector('#content').innerHTML = '<div id="feedList"><div class="post-media"><img></div></div>';
      passioMediaProteges.poserImage(document.querySelector('#feedList img'), url);
    }, url);
    const photo = page.locator('#feedList img');
    await expect(photo).toHaveAttribute('src', /^blob:/);
    const premiere = await photo.getAttribute('src');
    const demandes = () => srv.events.filter(e => e.kind === 'bytes').length;
    const avant = demandes();
    const src = await photo.evaluate(async (img, url) => {
      const neuve = document.createElement('img');
      neuve.setAttribute('data-pmp-src', url);
      img.replaceWith(neuve);
      await new Promise(requestAnimationFrame);
      return neuve.getAttribute('src');
    }, url);
    expect(src).toBe(premiere);
    expect(demandes()).toBe(avant);
    await page.evaluate(id => login(id), srv.B);
    expect(await photo.getAttribute('src')).toBeNull();
    expect(await photo.getAttribute('data-pmp-src')).toBeNull();
  });

  test('nouveau worker, client vivant : aucun ancien bearer partage ou rendu conserve',async({page})=>{
    expect(await page.evaluate(async url=>(await fetch(url,{method:'HEAD',headers:{'X-Passio-Media-Read':'1'}})).status,path(srv.A))).toBe(200);
    const before=await page.evaluate(()=>passioMediaProteges.etat().epoch);srv.restartWorker();
    await page.evaluate(async()=>{const changed=new Promise(r=>navigator.serviceWorker.addEventListener('controllerchange',r,{once:true}));await (await navigator.serviceWorker.getRegistration()).update();await changed;});
    expect(await page.evaluate(()=>passioMediaProteges.etat().epoch)).toBeGreaterThan(before);
    await page.evaluate(id=>login(id),srv.B);
    expect(await page.evaluate(async url=>(await fetch(url,{method:'HEAD',headers:{'X-Passio-Media-Read':'1'}})).status,path(srv.A))).toBe(404);
    expect(await page.evaluate(async url=>(await fetch(url,{method:'HEAD',headers:{'X-Passio-Media-Read':'1'}})).status,path(srv.B))).toBe(200);
  });

  test('image A deja rendue : nouveau Blob et references apres releve du worker au meme UID',async({page})=>{
    await page.evaluate(url=>{const image=document.createElement('img');image.id='same-uid-image';passioMediaProteges.poserImage(image,url);document.querySelector('#content').append(image);},path(srv.A));
    await page.waitForFunction(()=>{const image=document.querySelector('#same-uid-image');return image.src.startsWith('blob:')&&image.complete&&image.naturalWidth===1;});
    const before=await page.evaluate(()=>{const image=document.querySelector('#same-uid-image');return {blob:image.src,reference:image.getAttribute('data-pmp-src'),epoch:image.getAttribute('data-pmp-epoch'),images:passioMediaProteges.etat().images,bytes:passioMediaProteges.etat().imageBytes};});
    expect(before.images).toBe(1);expect(before.bytes).toBe(42);expect(before.reference).toBe(srv.origin+path(srv.A));
    const reads=srv.events.filter(event=>event.kind==='authorize').length;srv.restartWorker();
    await page.evaluate(async()=>{const changed=new Promise(resolve=>navigator.serviceWorker.addEventListener('controllerchange',resolve,{once:true}));await (await navigator.serviceWorker.getRegistration()).update();await changed;});
    await expect.poll(()=>page.evaluate(()=>{const image=document.querySelector('#same-uid-image');return {blob:image.src.startsWith('blob:'),width:image.naturalWidth,reference:image.getAttribute('data-pmp-src'),epoch:image.getAttribute('data-pmp-epoch')===String(passioMediaProteges.etat().epoch),images:passioMediaProteges.etat().images,bytes:passioMediaProteges.etat().imageBytes};})).toEqual({blob:true,width:1,reference:before.reference,epoch:true,images:1,bytes:42});
    expect(await page.locator('#same-uid-image').getAttribute('src')).not.toBe(before.blob);
    expect(await page.evaluate(async blob=>{try{await fetch(blob);return false;}catch(_){return true;}},before.blob)).toBe(true);
    expect(srv.events.filter(event=>event.kind==='authorize').length).toBeGreaterThan(reads);
    expect(srv.events.filter(event=>event.kind==='authorize').every(event=>event.subject==='A')).toBe(true);
    await page.evaluate(id=>login(id),srv.B);
    expect(await page.locator('#same-uid-image').getAttribute('src')).toBeNull();
    expect(await page.evaluate(()=>passioMediaProteges.etat().imageBytes)).toBe(0);
    expect(await page.evaluate(async url=>{try{await passioMediaProteges.charger(url,'image');return true;}catch(_){return false;}},path(srv.A))).toBe(false);
  });

  test('sans controle SW : image Blob explicite, offline sans ancien repli public',async({browser})=>{
    const context=await browser.newContext({serviceWorkers:'block'});
    try{
      await context.route('**/*',route=>new URL(route.request().url()).origin===srv.origin?route.continue():route.abort());
      const page=await context.newPage();await page.goto(srv.origin);await page.evaluate(id=>login(id),srv.A);
      const image=await page.evaluate(async url=>{const img=document.createElement('img');passioMediaProteges.poserImage(img,url);document.querySelector('#content').append(img);await new Promise((resolve,reject)=>{const until=setInterval(()=>{if(img.src.startsWith('blob:')&&img.complete&&img.naturalWidth){clearInterval(until);resolve();}},10);setTimeout(()=>{clearInterval(until);reject(new Error('fixture_image_timeout'));},5000);});return {blob:img.src.startsWith('blob:'),width:img.naturalWidth,controlled:!!navigator.serviceWorker.controller};},path(srv.A));
      expect(image).toEqual({blob:true,width:1,controlled:false});await context.setOffline(true);
      expect(await page.evaluate(async url=>{try{await passioMediaProteges.charger(url,'image');return false;}catch(_){return true;}},path(srv.A,'offline_unseen'))).toBe(true);
    }finally{await context.close();}
  });

  // Action 07 (2026-12-26) — APPAREIL PARTAGÉ HORS CONNEXION. A regarde une photo privée
  // décodée, le réseau tombe, A se déconnecte et B se connecte. La transition passe par la
  // VRAIE API du client (`authChanged`, appelée par le callback Auth d'app-08, PUIS adoption
  // de `MY_UID`), jamais par `login()` qui invaliderait à la place du client.
  const IMAGE_NEUTRE='data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
  const basculer=(page,id,event)=>page.evaluate(([id,event])=>{passioMediaProteges.authChanged(id?syntheticSession(id).data.session:null,event);MY_UID=id;},[id,event]);
  // Statut HTTP réel du courtier : une panne de connexion rend 'reseau', jamais 200 ni 404.
  const statut=(page,url)=>page.evaluate(async url=>{try{const r=await passioMediaProteges.avecSession(c=>fetch(url,{method:'POST',headers:{...c.headers,'X-Passio-Media-Read':'1'},signal:c.signal,cache:'no-store',credentials:'omit'}));return {status:r.status,octets:(await r.arrayBuffer()).byteLength};}catch(_){return {status:'reseau',octets:0};}},url);
  for(const avecSW of [true,false]){
    test('appareil partage hors ligne : A puis B par la vraie transition, photo privee retiree et non restituee — '+(avecSW?'avec':'sans')+' service worker',async({browser,context:contexteDefaut,page:pageDefaut})=>{
      let context=contexteDefaut,page=pageDefaut,propre=null;
      if(!avecSW){
        context=propre=await browser.newContext({serviceWorkers:'block'});
        await context.route('**/*',route=>new URL(route.request().url()).origin===srv.origin?route.continue():route.abort());
        page=await context.newPage();await sansDonneesDistantes(page);
        await page.goto(srv.origin);await basculer(page,srv.A,'SIGNED_IN');
      }
      try{
        const photo=path(srv.A),lectures=()=>srv.events.filter(e=>e.kind==='authorize'||e.kind==='bytes').length;
        // Le mode du worker est celui annoncé : sinon la variante ne prouve rien.
        expect(await page.evaluate(()=>!!navigator.serviceWorker.controller)).toBe(avecSW);
        await page.evaluate(url=>{const img=document.createElement('img');img.id='partage';img.style.cssText='width:40px;height:40px';passioMediaProteges.poserImage(img,url);document.querySelector('#content').append(img);},photo);
        await page.waitForFunction(()=>document.getElementById('partage').src.startsWith('blob:'));
        const affichee=await page.locator('#partage').evaluate(async i=>{await i.decode();return {src:i.src,width:i.naturalWidth};});
        expect(affichee.width).toBe(1);
        const sujets=srv.events.filter(e=>e.kind==='authorize').map(e=>e.subject);
        expect(sujets.length).toBeGreaterThan(0);expect(sujets.every(s=>s==='A')).toBe(true);
        // Mise hors ligne RÉELLE du contexte ; toute demande de repli public serait vue ici.
        const publics=[];context.on('request',r=>{if(/\/public\//.test(new URL(r.url()).pathname))publics.push(r.url());});
        await context.setOffline(true);
        // Témoin : hors ligne, la photo reste affichée et son Blob se relit encore.
        expect(await page.evaluate(async src=>{const i=document.getElementById('partage');let lu=-1;try{lu=(await (await fetch(src)).arrayBuffer()).byteLength;}catch(_){}
          return {enLigne:navigator.onLine,src:i.getAttribute('src')===src,width:i.naturalWidth,lu,octets:passioMediaProteges.etat().imageBytes,controle:!!navigator.serviceWorker.controller};},affichee.src))
          .toEqual({enLigne:false,src:true,width:1,lu:42,octets:42,controle:avecSW});
        const avantTransition=lectures();
        await basculer(page,null,'SIGNED_OUT');await basculer(page,srv.B,'SIGNED_IN');
        // Image retirée, ancienne adresse blob révoquée, rien en mémoire.
        expect(await page.evaluate(async src=>{const i=document.getElementById('partage');let revoquee=false;try{await fetch(src);}catch(_){revoquee=true;}
          return {src:i.getAttribute('src'),ref:i.getAttribute('data-pmp-src'),revoquee,octets:passioMediaProteges.etat().imageBytes};},affichee.src))
          .toEqual({src:null,ref:null,revoquee:true,octets:0});
        // Même photo privée, sans réseau : ni lecture, ni Blob, ni repli public, ni Cache API.
        expect(await page.evaluate(async url=>{
          let lu=false;try{await passioMediaProteges.charger(url,'image');lu=true;}catch(_){}
          const img=document.createElement('img');img.id='partage-bis';img.style.cssText='width:40px;height:40px';passioMediaProteges.poserImage(img,url);document.querySelector('#content').append(img);
          await new Promise((ok,ko)=>{const t=setTimeout(()=>ko(new Error('fixture_echec_timeout')),5000),o=new MutationObserver(()=>{if(img.getAttribute('aria-label')==='Média indisponible'){clearTimeout(t);o.disconnect();ok();}});o.observe(img,{attributes:true,attributeFilter:['aria-label']});});
          const src=img.getAttribute('src');img.remove();
          const caches_=[];for(const k of await caches.keys())caches_.push(...(await (await caches.open(k)).keys()).map(r=>r.url));
          return {lu,src,origine:document.getElementById('partage').getAttribute('src'),caches:caches_.filter(u=>u.includes('/private-media/'))};
        },photo)).toEqual({lu:false,src:IMAGE_NEUTRE,origine:null,caches:[]});
        expect(lectures()).toBe(avantTransition);expect(publics).toEqual([]);
        // Retour en ligne : B est REFUSÉ par le courtier sur la même photo (statut réel, sujet B).
        await context.setOffline(false);
        expect(await page.evaluate(()=>navigator.onLine)).toBe(true);
        srv.events.length=0;
        expect(await statut(page,srv.origin+photo)).toEqual({status:404,octets:0});
        expect(await page.evaluate(async url=>{try{await passioMediaProteges.charger(url,'image');return true;}catch(_){return false;}},photo)).toBe(false);
        const refus=srv.events.filter(e=>e.kind==='authorize').map(e=>e.subject);
        expect(refus.length).toBeGreaterThan(0);expect(refus.every(s=>s==='B')).toBe(true);
        expect(srv.events.filter(e=>e.kind==='bytes')).toEqual([]);
        expect(await page.locator('#partage').getAttribute('src')).toBeNull();
        // Témoin positif : même photo, même transport, bonne identité (A revient) — lue.
        await basculer(page,null,'SIGNED_OUT');await basculer(page,srv.A,'SIGNED_IN');
        srv.events.length=0;
        expect(await statut(page,srv.origin+photo)).toEqual({status:200,octets:42});
        expect(srv.events.filter(e=>e.kind==='authorize').map(e=>e.subject)).toEqual(['A']);
        expect(srv.events.filter(e=>e.kind==='bytes').map(e=>e.bytes)).toEqual([42]);
        expect(publics).toEqual([]);
      }finally{if(propre)await propre.close();}
    });
  }

  // Action 07 (2026-12-27) — RECONTRÔLE AU RETOUR. Un droit retiré sur un AUTRE appareil
  // refusait la lecture suivante, mais la photo déjà décodée restait affichée. Au retour au
  // premier plan et à la reconnexion, chaque visuel Blob à l'écran est reconfirmé sur un octet.
  test.describe('recontrole au retour',()=>{
    const garde=id=>`/private-media/posts/garde/${id}/original`,retire=id=>`/private-media/posts/retire/${id}/original`;
    const NO_STORE={'Cache-Control':'private, no-store'};
    const afficher=async(page,liste)=>{
      await page.evaluate(liste=>{for(const [id,url] of liste){const i=document.createElement('img');i.id=id;i.style.cssText='width:40px;height:40px';passioMediaProteges.poserImage(i,url);document.querySelector('#content').append(i);}},liste);
      for(const [id] of liste)await page.waitForFunction(id=>{const i=document.getElementById(id);return i&&i.src.startsWith('blob:')&&i.complete&&i.naturalWidth===1;},id);
      return page.evaluate(ids=>Object.fromEntries(ids.map(id=>[id,document.getElementById(id).src])),liste.map(x=>x[0]));
    };
    const suivre=page=>{const vus=[];page.on('request',r=>{const u=new URL(r.url());if(u.pathname.startsWith('/private-media/posts/'))vus.push({chemin:u.pathname,range:r.headers()['range']||null});});return vus;};
    // Retrait sur un autre appareil : c'est le courtier local qui tranche, sous l'identité
    // fictive B (qui n'a aucun droit sur cette photo), pour la seule sonde d'un octet.
    const retirerAilleurs=async(page,chemin)=>{
      const jetonB=await page.evaluate(id=>syntheticSession(id).data.session.access_token,srv.B);
      await page.route('**'+chemin,route=>{const h=route.request().headers();
        if(h.range&&h.authorization)return route.continue({headers:{...h,authorization:'Bearer '+jetonB}});return route.continue();});
    };
    const sources=(page,ids)=>page.evaluate(ids=>Object.fromEntries(ids.map(id=>[id,document.getElementById(id).getAttribute('src')])),ids);

    test('retrait sur un autre appareil puis reprise, sans relireAutorisations : la photo refusee disparait, la permise reste',async({page})=>{
      const avant=await afficher(page,[['garde',garde(srv.A)],['retire',retire(srv.A)]]);
      await page.evaluate(()=>{const src=document.getElementById('retire').src,vis=document.createElement('div');vis.id='fullImgViewer';vis.innerHTML='<img id="_fiv_img"><a id="fiv_dl">Télécharger</a>';document.body.append(vis);vis.querySelector('img').src=src;vis.querySelector('a').href=src;
        window.relectures=0;const f=passioMediaProteges.relireAutorisations;passioMediaProteges.relireAutorisations=function(){window.relectures++;return f.apply(this,arguments);};});
      await retirerAilleurs(page,retire(srv.A));
      const vus=suivre(page);srv.events.length=0;
      // Témoin : sans reprise, rien ne part et la visionneuse reste.
      await page.waitForTimeout(1200);expect(vus).toEqual([]);expect(await page.locator('#fullImgViewer').count()).toBe(1);
      // Reprise : retour au premier plan et reconnexion, chacun en double — une seule passe.
      await page.evaluate(()=>{for(let i=0;i<2;i++){document.dispatchEvent(new Event('visibilitychange'));window.dispatchEvent(new Event('online'));}});
      await expect.poll(()=>page.locator('#fullImgViewer').count(),{timeout:8000}).toBe(0);
      await expect.poll(async()=>String(await page.locator('#retire').getAttribute('src'))).not.toMatch(/^blob:/);
      await page.waitForTimeout(1500); // une relecture immédiate de la photo refusée se verrait ici
      expect(await page.evaluate(async({g,r})=>{const lu=async u=>{try{await fetch(u);return true;}catch(_){return false;}};const e=passioMediaProteges.etat();
        return {garde:document.getElementById('garde').getAttribute('src')===g,gardeLu:await lu(g),retireLu:await lu(r),relectures:window.relectures,images:e.images,octets:e.imageBytes};},{g:avant.garde,r:avant.retire}))
        .toEqual({garde:true,gardeLu:true,retireLu:false,relectures:0,images:1,octets:42});
      // Une sonde d'un octet par entrée, aucun doublon, aucun téléchargement après le refus.
      expect(vus.map(v=>v.chemin+' '+v.range).sort()).toEqual([garde(srv.A)+' bytes=0-0',retire(srv.A)+' bytes=0-0'].sort());
      expect(srv.events.filter(e=>e.kind==='authorize').map(e=>e.subject).sort()).toEqual(['A','B']);
      expect(srv.events.filter(e=>e.kind==='bytes').map(e=>e.bytes)).toEqual([1]);
    });

    test('401 ou reseau en panne ne prouvent pas un retrait ; les relances sont bornees',async({page})=>{
      const avant=await afficher(page,[['garde',garde(srv.A)],['retire',retire(srv.A)]]);
      let sondes=0;
      await page.route('**'+garde(srv.A),route=>{if(route.request().headers().range){sondes++;return route.abort('internetdisconnected');}return route.continue();});
      await page.route('**'+retire(srv.A),route=>{if(route.request().headers().range){sondes++;return route.fulfill({status:401,headers:NO_STORE,body:''});}return route.continue();});
      srv.events.length=0;
      await page.evaluate(()=>window.dispatchEvent(new Event('online')));
      await expect.poll(()=>sondes,{timeout:8000}).toBe(2);
      await page.waitForTimeout(800);
      expect(await sources(page,['garde','retire'])).toEqual(avant);
      expect(await page.evaluate(()=>passioMediaProteges.etat().imageBytes)).toBe(84);
      // Un nouveau retour dans la foulée ne relance rien : pas de boucle sur une panne.
      await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));await page.waitForTimeout(1500);
      expect(sondes).toBe(2);expect(await sources(page,['garde','retire'])).toEqual(avant);
      expect(srv.events.filter(e=>e.kind==='bytes')).toEqual([]);
    });

    test('un second retour dans les dix secondes reporte le controle et un droit retabli permet une nouvelle lecture',async({page})=>{
      const chemin=retire(srv.A);
      const avant=await afficher(page,[['retire',chemin]]);
      await page.clock.install();
      let statut=206,sondes=0;
      await page.route('**'+chemin,route=>{
        if(!route.request().headers().range)return route.continue();
        sondes++;
        if(statut===206)return route.continue();
        return route.fulfill({status:statut,headers:NO_STORE,body:''});
      });
      const reprise=()=>page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
      const fin=page.waitForResponse(r=>new URL(r.url()).pathname===chemin&&r.status()===206);
      await reprise();
      await fin;
      expect(sondes).toBe(1);
      expect(await sources(page,['retire'])).toEqual(avant);
      statut=404;
      await page.clock.fastForward(2500);
      await page.evaluate(()=>{for(let i=0;i<4;i++)window.dispatchEvent(new Event('online'));});
      await page.clock.fastForward(1500);
      expect(sondes).toBe(1);
      await page.clock.fastForward(10000);
      await expect.poll(()=>sondes,{timeout:5000}).toBe(2);
      await expect.poll(async()=>String(await page.locator('#retire').getAttribute('src'))).not.toMatch(/^blob:/);
      await page.clock.fastForward(12000);
      expect(sondes).toBe(2);
      statut=206;
      await reprise();
      await page.waitForFunction(old=>{const el=document.getElementById('retire');return el.src.startsWith('blob:')&&el.src!==old&&el.naturalWidth===1;},avant.retire);
    });

    test('reponse tardive : un refus en vol pendant une nouvelle epoque ne retire pas la photo relue',async({page})=>{
      const avant=await afficher(page,[['retire',retire(srv.A)]]);
      let lacher,tenue=0;const porte=new Promise(r=>lacher=r);
      await page.route('**'+retire(srv.A),async route=>{if(route.request().headers().range){tenue++;await porte;return route.fulfill({status:404,headers:NO_STORE,body:''}).catch(()=>{});}return route.continue();});
      await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
      await expect.poll(()=>tenue,{timeout:8000}).toBe(1);
      // Le droit est relu pendant que le refus est en vol : nouvelle époque, nouveau Blob.
      expect(await page.evaluate(()=>passioMediaProteges.relireAutorisations(passioMediaProteges.capture()))).toBe(true);
      await page.waitForFunction(p=>{const i=document.getElementById('retire');return i.src.startsWith('blob:')&&i.src!==p;},avant.retire);
      const relue=await sources(page,['retire']);
      lacher();await page.waitForTimeout(800);
      expect(await sources(page,['retire'])).toEqual(relue);
      expect(await page.evaluate(()=>passioMediaProteges.etat().images)).toBe(1);
    });
  });

  test('octets A deja autorises retardes, changement worker puis B : aucun rendu tardif',async({page})=>{
    srv.holdMedia();
    await page.evaluate(url=>{const img=document.createElement('img');img.id='held-image';passioMediaProteges.poserImage(img,url);document.querySelector('#content').append(img);},path(srv.A));
    await expect.poll(()=>srv.held).toBe(true);
    expect(srv.events.some(e=>e.kind==='authorized-held')).toBe(true);srv.restartWorker();
    const diagnostic=await page.evaluate(async id=>{
      const registration=await navigator.serviceWorker.getRegistration();
      window.workerHandoff=new Promise(r=>navigator.serviceWorker.addEventListener('controllerchange',()=>{login(id);r();},{once:true}));
      registration.update();
      registration.addEventListener('updatefound',()=>{const installing=registration.installing;if(installing)installing.addEventListener('statechange',()=>{if(installing.state==='installed'&&registration.waiting)registration.waiting.postMessage({type:'SKIP_WAITING'});});});
      return Promise.race([workerHandoff.then(()=>({changed:true})),new Promise(r=>setTimeout(()=>r({changed:false,installing:registration.installing&&registration.installing.state,waiting:registration.waiting&&registration.waiting.state,active:registration.active&&registration.active.state,client:passioMediaProteges.etat()}),3000))]);
    },srv.B);
    if(!diagnostic.changed){
      // Worker installed : emprunter le meme SKIP_WAITING explicite que l'UI de mise a jour.
      // L'annulation doit etre confirmee avant cette demande, sans inventer controllerchange.
      expect(diagnostic.waiting).toBe('installed');expect(diagnostic.active).toBe('activated');
      expect(diagnostic.client.canaux).toBe(0);
      await expect.poll(()=>srv.events.some(e=>e.kind==='request-aborted')).toBe(true);
      await page.evaluate(async()=>{const reg=await navigator.serviceWorker.getRegistration();reg.waiting.postMessage({type:'SKIP_WAITING'});await workerHandoff;});
      test.info().annotations.push({type:'runtime',description:'Activation explicite du worker installed après annulation confirmée du flux.'});
    }
    // POST ignore tous les workers : l'AbortController de la page coupe ce flux.
    expect(await page.evaluate(()=>passioMediaProteges.etat().canaux)).toBe(0);
    await expect.poll(()=>srv.events.some(e=>e.kind==='request-aborted')).toBe(true);
    srv.releaseMedia();
    await expect.poll(()=>srv.events.some(e=>e.kind==='held-aborted')).toBe(true);
    const result=await page.evaluate(async()=>{
      const img=document.querySelector('#held-image'),cached=[];
      for(const name of await caches.keys())cached.push(...(await (await caches.open(name)).keys()).map(r=>r.url));
      return {src:img.getAttribute('src'),width:img.naturalWidth,blobs:passioMediaProteges.etat().imageBytes,cached:cached.filter(u=>u.includes('/private-media/'))};
    });
    expect(result).toEqual({src:null,width:0,blobs:0,cached:[]});
    expect(srv.events.some(e=>e.kind==='held-released')).toBe(false);
  });
});

test('vrai ancien SW453 : zero cache media/capacites, aucun octet A apres logout ou B',async({browser})=>{
  const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
  const legacy=fs.readFileSync(path.join(__dirname,'fixtures/medias-proteges-sw-legacy-45362dc.js'));
  expect(crypto.createHash('sha256').update(legacy).digest('hex')).toBe('11339b9c2a59d92ff466850f9a6a8927948363bfee1539e52b1a594e3a3274cf');
  const srv=await localMediaServer({diagnosticSource:legacy.toString('utf8'),observeLegacyCache:true,candidatePost:process.env.PASSIO_MEDIA_POST_CANDIDATE==='1',legacyRelayProbe:process.env.PASSIO_MEDIA_LEGACY_RELAY_PROBE==='1',legacyGetProbe:process.env.PASSIO_MEDIA_LEGACY_GET_PROBE==='1'});
  const context=await browser.newContext();
  try{
    await context.route('**/*',route=>new URL(route.request().url()).origin===srv.origin?route.continue():route.abort());
    const page=await context.newPage();await page.goto(srv.origin);await page.evaluate(()=>startWorker());
    const result=await page.evaluate(async({a,b})=>{
      login(a);await passioMediaProteges.capacites();
      const uri=`https://media.passio.invalid/private-media/posts/private/${a}/original`;
      const first=await passioMediaProteges.charger(uri,'image'),aBytes=(await (await fetch(first)).arrayBuffer()).byteLength;
      const marked=await passioMediaProteges.avecSession(c=>fetch(passioMediaProteges.route(uri),{headers:{...c.headers,'X-Passio-Media-Read':'1'},cache:'no-store',credentials:'omit',signal:c.signal}));
      await new Promise((resolve,reject)=>{const channel=new MessageChannel(),nonce=crypto.randomUUID(),timer=setTimeout(()=>reject(new Error('fixture_cache_drain_timeout')),2000);
        channel.port1.onmessage=event=>{if(event.data&&event.data.type==='PASSIO_TEST_CACHE_DRAINED'&&event.data.nonce===nonce){clearTimeout(timer);channel.port1.close();resolve();}};
        navigator.serviceWorker.controller.postMessage({type:'PASSIO_TEST_CACHE_DRAIN',nonce},[channel.port2]);});
      let cacheCount=0;for(const key of await caches.keys())cacheCount+=(await (await caches.open(key)).keys()).filter(r=>new URL(r.url).pathname.startsWith('/private-media/')).length;
      async function lire(){try{await passioMediaProteges.charger(uri,'image');return true;}catch(_){return false;}}
      login(null);const logoutSuccess=await lire();login(b);const bSuccess=await lire();
      return {aBytes,get:marked.status,getBytes:(await marked.arrayBuffer()).byteLength,cacheCount,logoutSuccess,bSuccess};
    },{a:srv.A,b:srv.B});
    expect(result).toEqual({aBytes:42,get:405,getBytes:0,cacheCount:0,logoutSuccess:false,bSuccess:false});
  }finally{await context.close();await srv.close();}
});
