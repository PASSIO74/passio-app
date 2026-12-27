const fs=require('node:fs');
const path=require('node:path');
const {test,expect}=require('@playwright/test');
const {localMediaServer}=require('./medias-proteges-local.cjs');
const {projetSupabaseVide}=require('./app-helper');
const { lireSource } = require("../../scripts/lib/sources-app.cjs");
// LOT 1 « médias visibles » (2026-12-22) — UNE lecture réseau par vidéo demandée.
//
// Tant qu'une vidéo protégée du fil se télécharge, « ▶ Lire » reste affiché. Sur un
// réseau mobile lent on rappuie : chaque appui abandonnait la lecture en vol et en
// repartait une neuve, de zéro. MESURE (requêtes POST émises par la page pour la
// même vidéo, trois appuis pendant le téléchargement) : 3 avant le lot, 1 après.
// Le compteur est celui du réseau de la page (route Playwright), pas un compteur
// interne : rejouer ce fichier sur le code d'avant donne « reçu 3, attendu 1 ».
//
// ISOLATION : fixture HTTP loopback entièrement synthétique (vrai espace de noms des
// médias protégés, vrai relais, vrai courtier local), aucune app complète ni Supabase
// distant. La carte et le bouton sont ceux du produit : le bloc « vidéos publiques »
// d'app-02 est injecté tel quel (videoPubliqueHTML, lireVideoPubliqueBouton,
// lancerVideoPublique, arreterVideoPublique).
test.use({viewport:{width:390,height:844},hasTouch:true});
test.beforeEach(async({page})=>{await projetSupabaseVide(page);});
test.describe('medias visibles · une lecture reseau par video demandee',()=>{
  let srv,demandes,porte,ouvrir;
  const chemin=(id,kind)=>`/private-media/posts/${kind}/${id}/original`;
  const compter=p=>demandes.filter(d=>d===p).length;
  function retenir(){porte=new Promise(r=>{ouvrir=r;});}
  function relacher(){if(ouvrir)ouvrir();porte=null;ouvrir=null;}
  function blocVideosPubliques(){
    const brut=lireSource("js/app-02-state-utils.js");
    const debut=brut.indexOf('function preferencesVideoPublique()'),fin=brut.indexOf('function miniatureVideoPubliqueHTML(');
    expect(debut).toBeGreaterThan(-1);expect(fin).toBeGreaterThan(debut);
    // `safeUrlAttr` : seule dépendance hors bloc ; l'adresse de la fixture est sans guillemet.
    return 'function safeUrlAttr(u){return String(u).replace(/"/g,"&quot;");}\n'+brut.slice(debut,fin);
  }
  test.beforeEach(async({context,page})=>{
    srv=await localMediaServer();demandes=[];porte=null;ouvrir=null;
    await context.route('**/*',async route=>{
      const requete=route.request(),url=new URL(requete.url());
      if(url.origin!==srv.origin)return route.abort();
      if(requete.method()==='POST'&&/^\/private-media\/(posts|stories)\//.test(url.pathname)){
        demandes.push(url.pathname);
        if(porte)await porte;
      }
      // Une requête abandonnée par la page pendant la retenue n'a plus de suite.
      try{await route.continue();}catch(_){}
    });
    // Sans service worker : le client lit par Blob explicite, chaque lecture est une requête de la page.
    await page.goto(srv.origin);
    await page.evaluate(id=>login(id),srv.A);
    await page.addScriptTag({content:blocVideosPubliques()});
  });
  test.afterEach(async()=>{relacher();await srv.close();});

  async function poserCartes(page,chemins){
    await page.evaluate(liste=>{
      document.querySelector('#content').innerHTML=liste.map(c=>'<article class="post">'+videoPubliqueHTML(location.origin+c)+'</article>').join('');
      lierLecteursPublication(document.getElementById('content'));
    },chemins);
    return page.locator('[data-video-public-play]');
  }
  const etatVideo=(page,rang)=>page.evaluate(i=>{
    const v=document.querySelectorAll('video[data-video-public-src]')[i];
    return {blob:/^blob:/.test(v.getAttribute('src')||''),pret:passioMediaProteges.pret(v),preload:v.getAttribute('preload'),resident:passioMediaProteges.etat().mediaResident};
  },rang);

  test('trois appuis sur « ▶ Lire » pendant le telechargement : une seule lecture reseau',async({page,browserName})=>{
    const video=chemin(srv.A,'video');
    const boutons=await poserCartes(page,[video]);
    // Rien ne part sans geste : la carte du fil est en preload="none", sans source.
    await page.waitForTimeout(300);
    expect(compter(video)).toBe(0);
    expect((await etatVideo(page,0)).preload).toBe('none');

    retenir();
    await boutons.first().click();
    await expect.poll(()=>compter(video)).toBe(1);
    // La porte reste affichée pendant le téléchargement : on rappuie.
    await expect(boutons.first()).toBeVisible();
    await boutons.first().click();
    await page.waitForTimeout(200);
    await boutons.first().click();
    await page.waitForTimeout(400);
    const mesure=compter(video);
    test.info().annotations.push({type:'mesure',description:`POST video pour 3 appuis pendant le telechargement : ${mesure} (avant le lot 1 : 3)`});
    expect(mesure).toBe(1);

    relacher();
    // Transport sur tous les moteurs. Comme dans medias-proteges-client,
    // WebKit Windows ne décode pas ce WebM VP9, même lu directement (code 4).
    await expect.poll(async()=>(await etatVideo(page,0)).blob).toBe(true);
    const fin=await etatVideo(page,0);
    expect(fin.pret).toBe(true);expect(fin.resident).toBe(true);
    const taille=await page.evaluate(async()=>{
      const source=document.querySelector('video[data-video-public-src]').src;
      return (await (await fetch(source)).arrayBuffer()).byteLength;
    });
    expect(taille).toBe(srv.videoBytes);
    if(browserName==='chromium'){
      const videoElement=page.locator('video[data-video-public-src]');
      await expect.poll(()=>videoElement.evaluate(v=>[v.videoWidth,v.videoHeight])).toEqual([160,90]);
      await expect(videoElement).toHaveJSProperty('controls',true);
    }
    expect(compter(video)).toBe(1);
    // Le courtier n'a servi les octets de la vidéo qu'une fois.
    expect(srv.events.filter(e=>e.kind==='bytes'&&e.category==='video').length).toBe(1);
  });

  test('une AUTRE video demandee remplace toujours la lecture en vol, et la premiere peut repartir',async({page})=>{
    const premiere=chemin(srv.A,'video'),seconde=premiere.replace('/posts/','/stories/');
    const boutons=await poserCartes(page,[premiere,seconde]);
    retenir();
    await boutons.nth(0).click();
    await expect.poll(()=>compter(premiere)).toBe(1);
    await boutons.nth(1).click();
    await expect.poll(()=>compter(seconde)).toBe(1);
    // Remplacée, la première n'est plus joignable : y revenir est une vraie nouvelle lecture.
    await page.waitForTimeout(200);
    await boutons.nth(0).click();
    await expect.poll(()=>compter(premiere)).toBe(2);
    await page.waitForTimeout(300);
    expect(compter(seconde)).toBe(1);
    relacher();
    await expect.poll(async()=>(await etatVideo(page,0)).blob).toBe(true);
    // Un seul média résident : la seconde carte n'a rien gardé.
    expect((await etatVideo(page,1)).blob).toBe(false);
    expect(compter(premiere)).toBe(2);expect(compter(seconde)).toBe(1);
  });

  test('arrêter pendant le téléchargement empêche un démarrage tardif, puis un nouvel appui repart',async({page})=>{
    const video=chemin(srv.A,'video');
    const boutons=await poserCartes(page,[video]);
    retenir();
    await page.evaluate(()=>{
      window.lecture=lancerVideoPublique(document.querySelector('video'),true);
    });
    await expect.poll(()=>compter(video)).toBe(1);
    await page.evaluate(()=>arreterVideoPublique(document.querySelector('video')));
    relacher();
    expect(await page.evaluate(()=>window.lecture)).toBe(false);
    expect(await etatVideo(page,0)).toMatchObject({blob:false,pret:false,resident:false});
    await expect(boutons.first()).toBeVisible();
    await boutons.first().click();
    await expect.poll(async()=>(await etatVideo(page,0)).pret).toBe(true);
    expect(compter(video)).toBe(2);
  });

  test('autoplay désactivé reste silencieux, un appui rejoint un autoplay déjà demandé',async({page})=>{
    const video=chemin(srv.A,'video');
    const boutons=await poserCartes(page,[video]);
    const lance=await page.evaluate(()=>{
      window.getCurrentConfig=()=>({content:{autoplay:false}});
      return lancerVideoPublique(document.querySelector('video'),false);
    });
    expect(lance).toBe(false);
    expect(compter(video)).toBe(0);
    retenir();
    await page.evaluate(()=>{
      window.getCurrentConfig=()=>({content:{autoplay:true,dataEco:false}});
      const v=document.querySelector('video');
      v.muted=true;
      window.automatique=lancerVideoPublique(v,false);
    });
    await expect.poll(()=>compter(video)).toBe(1);
    await boutons.first().click();
    // Le choix explicite prime au retour même si l'économie est activée entre-temps.
    await page.evaluate(()=>{window.getCurrentConfig=()=>({content:{dataEco:true}});});
    relacher();
    await expect(page.locator('video')).toHaveAttribute('data-video-public-volontaire','1');
    expect(compter(video)).toBe(1);
  });

  test('un autoplay venu après un appui ne peut pas effacer le geste',async({page})=>{
    const video=chemin(srv.A,'video');
    const boutons=await poserCartes(page,[video]);
    retenir();
    await boutons.first().click();
    await expect.poll(()=>compter(video)).toBe(1);
    await page.evaluate(()=>{
      window.getCurrentConfig=()=>({content:{autoplay:true,dataEco:false}});
      window.auto=lancerVideoPublique(document.querySelector('video'),false);
      window.getCurrentConfig=()=>({content:{dataEco:true}});
    });
    relacher();
    await expect(page.locator('video')).toHaveAttribute('data-video-public-volontaire','1');
    expect(compter(video)).toBe(1);
  });

  test('deux cartes de la même vidéo gardent des lectures distinctes',async({page})=>{
    const video=chemin(srv.A,'video');
    const boutons=await poserCartes(page,[video,video]);
    retenir();
    await boutons.first().click();
    await expect.poll(()=>compter(video)).toBe(1);
    await boutons.last().click();
    await expect.poll(()=>compter(video)).toBe(2);
    relacher();
    await expect.poll(async()=>(await etatVideo(page,1)).pret).toBe(true);
    expect((await etatVideo(page,0)).blob).toBe(false);
  });

  test('un élément réaffecté avant la réponse ne démarre pas son ancienne vidéo',async({page})=>{
    const video=chemin(srv.A,'video');
    await poserCartes(page,[video]);
    retenir();
    await page.evaluate(()=>{window.ancienne=lancerVideoPublique(document.querySelector('video'),true);});
    await expect.poll(()=>compter(video)).toBe(1);
    await page.evaluate(()=>document.querySelector('video').removeAttribute('data-video-public-src'));
    relacher();
    expect(await page.evaluate(()=>window.ancienne)).toBe(false);
    expect(await page.locator('video').getAttribute('src')).toBeNull();
    expect(await page.evaluate(()=>passioMediaProteges.etat().mediaResident)).toBe(false);
  });

  test('invalidation sans changement de compte : une nouvelle autorisation reste nécessaire',async({page})=>{
    const video=chemin(srv.A,'video');
    await poserCartes(page,[video]);
    retenir();
    await page.evaluate(()=>{window.ancienne=lancerVideoPublique(document.querySelector('video'),true);});
    await expect.poll(()=>compter(video)).toBe(1);
    await page.evaluate(id=>passioMediaProteges.invalider(id),srv.A);
    await page.evaluate(url=>{
      const v=document.querySelector('video');
      v.setAttribute('data-video-public-src',location.origin+url);
      window.nouvelle=lancerVideoPublique(v,true);
    },video);
    await expect.poll(()=>compter(video)).toBe(2);
    relacher();
    expect(await page.evaluate(()=>window.ancienne)).toBe(false);
    await expect.poll(async()=>(await etatVideo(page,0)).pret).toBe(true);
  });

  test('changement de compte en cours : le second ne reprend ni les octets ni le droit du premier',async({page})=>{
    const video=chemin(srv.A,'video');
    await poserCartes(page,[video]);
    retenir();
    await page.evaluate(()=>{window.ancienne=lancerVideoPublique(document.querySelector('video'),true);});
    await expect.poll(()=>compter(video)).toBe(1);
    await page.evaluate(id=>login(id),srv.B);
    relacher();
    expect(await page.evaluate(()=>window.ancienne)).toBe(false);
    await poserCartes(page,[video]);
    expect(await page.evaluate(()=>lancerVideoPublique(document.querySelector('video'),true))).toBe(false);
    expect(compter(video)).toBe(2);
    expect(await etatVideo(page,0)).toMatchObject({blob:false,pret:false,resident:false});
    expect(srv.events.some(e=>e.kind==='authorize'&&e.subject==='B')).toBe(true);
  });

  test('rien n est garde : une video lue puis arretee repasse par le courtier',async({page})=>{
    const video=chemin(srv.A,'video');
    const boutons=await poserCartes(page,[video]);
    await boutons.first().click();
    await expect.poll(async()=>(await etatVideo(page,0)).blob).toBe(true);
    expect(compter(video)).toBe(1);
    // Arrêt du produit (changement d'écran, onglet masqué) : la source est retirée.
    await page.evaluate(()=>arreterVideoPublique(document.querySelector('video[data-video-public-src]')));
    expect((await etatVideo(page,0)).blob).toBe(false);
    await expect(boutons.first()).toBeVisible();
    await boutons.first().click();
    await expect.poll(()=>compter(video)).toBe(2);
    await expect.poll(async()=>(await etatVideo(page,0)).blob).toBe(true);
    // Deux lectures autorisées par le courtier, aucune réponse servie depuis un cache.
    expect(srv.events.filter(e=>e.kind==='bytes'&&e.category==='video').length).toBe(2);
    const gardes=await page.evaluate(async()=>{const urls=[];for(const k of await caches.keys())urls.push(...(await (await caches.open(k)).keys()).map(r=>r.url));return urls.filter(u=>u.includes('/private-media/'));});
    expect(gardes).toEqual([]);
  });
});
