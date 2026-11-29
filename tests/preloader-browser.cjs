'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),http=require('node:http'),path=require('node:path'),playwright=require('playwright');
const root=path.resolve(__dirname,'../dist');
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.png':'image/png','.webp':'image/webp','.svg':'image/svg+xml','.ttf':'font/ttf','.woff2':'font/woff2'};
const character={version:1,skin:'light',name:'Проверка загрузки',level:1};
const progress={version:1,gold:73,levels:{power:0,vitality:0,tempo:0}};
const server=http.createServer((req,res)=>{
 const pathname=new URL(req.url,'http://localhost').pathname,file=path.resolve(root,'.'+(pathname==='/'?'/index.html':pathname));
 if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404);res.end();return;}
 res.setHeader('Content-Type',mime[path.extname(file)]||'application/octet-stream');fs.createReadStream(file).pipe(res);
});
function deferred(){let resolve;const promise=new Promise(done=>{resolve=done;});return {promise,resolve};}
async function instrument(page){
 await page.route('https://**/*',route=>route.fulfill({status:200,contentType:'text/javascript',body:''}));
 await page.addInitScript(({character,progress})=>{
  localStorage.setItem('ember.character.v1',JSON.stringify(character));localStorage.setItem('ember.progress.v1',JSON.stringify(progress));
  let combat;Object.defineProperty(window,'EmberCombat',{configurable:true,get:()=>combat,set:api=>{combat={...api,createBattle:options=>{window.__battle=api.createBattle(options);window.__battleCount=(window.__battleCount||0)+1;return window.__battle;}};}});
  window.__loaderHistory=[];
  new MutationObserver(()=>{const loader=document.getElementById('preloader'),bar=document.getElementById('preloader-bar');if(loader&&bar)window.__loaderHistory.push({hidden:loader.hidden,percent:Number(bar.getAttribute('aria-valuenow')),inert:[...document.querySelectorAll('[data-preloader-content]')].every(e=>e.inert),elapsed:window.__battle?.getState().elapsed||0});}).observe(document,{subtree:true,childList:true,attributes:true,attributeFilter:['hidden','aria-valuenow','data-state']});
 },{character,progress});
}
async function assertGeometry(page,width,height){
 const box=await page.locator('#preloader').boundingBox();assert.ok(box);assert.equal(box.x,0);assert.equal(box.y,0);assert.equal(Math.round(box.width),width);assert.equal(Math.round(box.height),height);
 const fit=await page.evaluate(()=>({width:innerWidth,height:innerHeight,scrollWidth:document.documentElement.scrollWidth,scrollHeight:document.documentElement.scrollHeight,bodyWidth:document.body.scrollWidth,bodyHeight:document.body.scrollHeight,inert:[...document.querySelectorAll('[data-preloader-content]')].every(e=>e.inert&&e.getAttribute('aria-busy')==='true'),blocked:document.getElementById('preloader').contains(document.elementFromPoint(innerWidth/2,innerHeight/2))}));
 assert.ok(fit.scrollWidth<=width&&fit.bodyWidth<=width,'the loading screen must not scroll horizontally');assert.ok(fit.scrollHeight<=height&&fit.bodyHeight<=height,'the loading screen must not scroll vertically');assert.equal(fit.inert,true);assert.equal(fit.blocked,true);
 for(const id of ['preloader-label','preloader-bar','preloader-percent']){const b=await page.locator('#'+id).boundingBox();assert.ok(b&&b.width>0&&b.height>0&&b.x>=0&&b.y>=0&&b.x+b.width<=width+1&&b.y+b.height<=height+1,id+' must fit inside the viewport');}
}
async function settled(page,{reducedMotion=false}={}){
 await page.waitForFunction(()=>document.getElementById('preloader').hidden,{},{timeout:15000});
 assert.equal(await page.locator('[data-preloader-content][inert]').count(),0);
 assert.equal(await page.locator('[data-preloader-content][aria-busy="true"]').count(),0);
 assert.equal(await page.locator('#preloader-bar').getAttribute('aria-valuenow'),'100');
 if(!reducedMotion)assert.ok(await page.evaluate(()=>window.__loaderHistory.some(s=>s.percent===100&&!s.hidden&&s.inert&&s.elapsed===0)),'100% must be reported while the screen is still blocked during the fade');
 assert.deepEqual(await page.evaluate(()=>({character:JSON.parse(localStorage.getItem('ember.character.v1')),progress:JSON.parse(localStorage.getItem('ember.progress.v1'))})),{character,progress},'startup/retry must preserve saved character and wallet');
}
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const origin='http://127.0.0.1:'+server.address().port;
 try{
  for(const name of (process.env.EMBER_BROWSER_ENGINES||'chromium,webkit').split(',')){
   assert.ok(playwright[name],'unsupported browser '+name);const browser=await playwright[name].launch({headless:true});
   try{
    for(const scenario of [
     {name:'slow-game',url:'/',asset:'**/assets/battlefield-moonlit-forest-v2.webp',width:320,height:568},
     {name:'slow-fighter',url:'/',asset:'**/assets/enemies/lpc/skeleton-shoot.png',width:390,height:844},
     {name:'slow-creator',url:'/create.html',asset:'**/assets/characters/light.png',width:320,height:568},
     {name:'retry-game',url:'/',asset:'**/assets/battlefield-moonlit-forest-v2.webp',width:320,height:568,retry:true},
     {name:'retry-creator',url:'/create.html',asset:'**/assets/characters/light.png',width:320,height:568,retry:true},
     {name:'landscape-reduced',url:'/',asset:'**/assets/battlefield-moonlit-forest-v2.webp',width:667,height:375,reducedMotion:'reduce'}
    ]){
     const page=await browser.newPage({viewport:{width:scenario.width,height:scenario.height},hasTouch:true,isMobile:true,deviceScaleFactor:1,reducedMotion:scenario.reducedMotion||'no-preference'}),errors=[];let navigations=0;page.on('pageerror',e=>errors.push(e.message));page.on('framenavigated',frame=>{if(frame===page.mainFrame())navigations++;});
     try{
      await instrument(page);const requested=deferred(),release=deferred();let first=true;
      await page.route(scenario.asset,async route=>{if(!first){await route.continue();return;}first=false;requested.resolve();await release.promise;if(scenario.retry)await route.abort('failed');else await route.continue();});
      await page.goto(origin+scenario.url,{waitUntil:'domcontentloaded'});await requested.promise;
      await assertGeometry(page,scenario.width,scenario.height);assert.equal(await page.evaluate(()=>window.__battle?.getState().elapsed||0),0);
      const before=await page.locator('#preloader-percent').innerText();await page.waitForTimeout(150);assert.equal(await page.locator('#preloader').isVisible(),true);assert.notEqual(await page.locator('#preloader-percent').innerText(),'100%');assert.equal(await page.evaluate(()=>window.__battle?.getState().elapsed||0),0);
      if(scenario.url==='/'){await page.evaluate(()=>{window.__autoClicks=0;document.getElementById('auto-button').addEventListener('click',()=>window.__autoClicks++);});const b=await page.locator('#auto-button').boundingBox();await page.touchscreen.tap(b.x+b.width/2,b.y+b.height/2);assert.equal(await page.evaluate(()=>window.__autoClicks),0);}
      // A screenshot waits for document.fonts.ready in Playwright 1.51;
      // that may wait for the deliberately held image and deadlock this test.
      assert.ok(before.endsWith('%'));release.resolve();
      if(scenario.retry){
       await page.waitForFunction(()=>document.getElementById('preloader').dataset.state==='error');assert.equal(await page.evaluate(()=>window.__battle?.getState().elapsed||0),0);assert.equal(await page.locator('#preloader-retry').isVisible(),true);
       await page.evaluate(()=>{document.getElementById('preloader-label').textContent='Не удалось загрузить изображение леса. Проверь соединение с интернетом и повтори загрузку приключения.';});await assertGeometry(page,scenario.width,scenario.height);
       const retry=await page.locator('#preloader-retry').boundingBox();assert.ok(retry&&retry.y+retry.height<=scenario.height&&retry.height>=40,'retry must stay visible and tappable with a long error message');
       await page.locator('#preloader-retry').click();
      }
      await settled(page,{reducedMotion:scenario.reducedMotion==='reduce'});assert.equal(navigations,1,'retry must reuse the current page');if(scenario.url==='/'){assert.equal(await page.evaluate(()=>window.__battleCount),1,'retry cannot construct a new battle');const heading=await page.locator('.stage-heading').evaluate(element=>{const number=getComputedStyle(document.getElementById('wave-number'));return {font:number.fontFamily,weight:number.fontWeight,numerals:number.fontVariantNumeric,fit:element.scrollWidth<=element.clientWidth};});assert.match(heading.font,/Manrope/);assert.equal(heading.weight,'800');assert.match(heading.numerals,/tabular-nums/);assert.equal(heading.fit,true);}assert.deepEqual(errors,[]);console.log(name+': '+scenario.name+' blocking, progress, fit and completion OK');
     }finally{await page.close();}
    }
   }finally{await browser.close();}
  }
 }finally{server.close();}
})().catch(error=>{console.error(error);process.exitCode=1;server.close();});
