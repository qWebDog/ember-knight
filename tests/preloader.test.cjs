'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=()=>fs.readFileSync(path.resolve(__dirname,'../dist/preloader.js'),'utf8');
function harness({reducedMotion=false,fonts}={}){
 const nodes=new Map(),images=[],timers=new Map();let now=0,serial=0;
 class Element{
  constructor(){this.hidden=false;this.inert=false;this.textContent='';this.disabled=false;this.attributes={};this.dataset={};this.handlers={};this.style={setProperty(name,value){this[name]=value;}};this.classes=new Set();this.classList={add:(...names)=>names.forEach(n=>this.classes.add(n)),remove:(...names)=>names.forEach(n=>this.classes.delete(n)),contains:name=>this.classes.has(name),toggle:(name,on)=>{if(on??!this.classes.has(name))this.classes.add(name);else this.classes.delete(name);}};}
  setAttribute(name,value){this.attributes[name]=String(value);}getAttribute(name){return this.attributes[name]??null;}removeAttribute(name){delete this.attributes[name];}
  addEventListener(type,fn){(this.handlers[type]||=[]).push(fn);}removeEventListener(type,fn){this.handlers[type]=(this.handlers[type]||[]).filter(x=>x!==fn);}
  click(){if(this.disabled)return;for(const fn of this.handlers.click||[])fn({target:this});this.onclick?.({target:this});}focus(){this.focused=true;}
 }
 const node=selector=>{if(!nodes.has(selector))nodes.set(selector,new Element());return nodes.get(selector);};
 const content=[node('content:main'),node('content:footer')];node('#preloader-retry').hidden=true;
 const setTimeout=(callback,delay=0)=>{const id=++serial;timers.set(id,{at:now+delay,callback});return id;},clearTimeout=id=>timers.delete(id);
 class Image{constructor(){images.push(this);}set src(value){this.path=value;}get src(){return this.path;}decode(){return Promise.resolve();}}
 const document={querySelector:node,getElementById:id=>node('#'+id),querySelectorAll:selector=>{assert.equal(selector,'[data-preloader-content]');return content;},documentElement:node('html'),fonts};
 const window={document,Image,setTimeout,clearTimeout,matchMedia:()=>({matches:reducedMotion}),performance:{now:()=>now},requestAnimationFrame:fn=>setTimeout(()=>fn(now),16)};
 const context=vm.createContext({window,document,Image,setTimeout,clearTimeout,requestAnimationFrame:window.requestAnimationFrame,performance:window.performance});vm.runInContext(source(),context,{filename:'preloader.js'});
 const flush=()=>new Promise(resolve=>setImmediate(resolve));
 async function tick(ms){const until=now+ms;for(;;){const next=[...timers].filter(([,t])=>t.at<=until).sort((a,b)=>a[1].at-b[1].at)[0];if(!next)break;now=next[1].at;timers.delete(next[0]);next[1].callback();await flush();}now=until;await flush();}
 return {api:window.EmberPreloader,node,content,images,timers,tick,flush};
}
function assertBlocked(ui){assert.equal(ui.node('#preloader').hidden,false);for(const content of ui.content){assert.equal(content.inert,true);assert.equal(content.getAttribute('aria-busy'),'true');}}

test('loading blocks the underlying screen and progress advances only at reported milestones',async()=>{
 const ui=harness(),run=ui.api.begin({message:'Готовим героя'});assertBlocked(ui);assert.equal(run.active,true);assert.equal(ui.node('#preloader-label').textContent,'Готовим героя');
 run.progress(32,'Загружаем лес');assert.equal(ui.node('#preloader-bar').getAttribute('aria-valuenow'),'32');assert.equal(ui.node('#preloader-percent').textContent,'32%');assert.equal(ui.node('#preloader-fill').style.width,'32%');
 await ui.tick(2000);assert.equal(ui.node('#preloader-percent').textContent,'32%','elapsed time cannot invent progress');assertBlocked(ui);
 run.progress(18,'Поздняя стадия');assert.equal(ui.node('#preloader-percent').textContent,'32%','out-of-order milestones cannot move the bar backwards');
 let settled;run.finish().then(value=>{settled=value;});assert.equal(ui.node('#preloader-percent').textContent,'100%');assertBlocked(ui);await ui.tick(299);assert.equal(settled,undefined);assertBlocked(ui);
 await ui.tick(32);assert.equal(settled,true);assert.equal(ui.node('#preloader').hidden,true);assert.equal(run.active,false);for(const content of ui.content){assert.equal(content.inert,false);assert.notEqual(content.getAttribute('aria-busy'),'true');}
});

test('an error stays blocking and retry starts a fresh run without letting a stale completion dismiss it',async()=>{
 const ui=harness();let retries=0,next;
 const old=ui.api.begin({retry:()=>{retries++;next=ui.api.begin({message:'Повторная загрузка'});}});old.progress(44);old.fail('Не удалось загрузить лес');assertBlocked(ui);assert.equal(ui.node('#preloader-retry').hidden,false);assert.match(ui.node('#preloader-label').textContent,/Не удалось загрузить лес/);
 await ui.tick(1000);assertBlocked(ui);ui.node('#preloader-retry').click();assert.equal(retries,1);assert.equal(next.active,true);assert.equal(old.active,false);old.progress(100);old.fail('Устаревшая ошибка');assert.equal(ui.node('#preloader-label').textContent,'Повторная загрузка');
 let stale;old.finish().then(value=>{stale=value;});await ui.tick(350);assert.equal(stale,false);assertBlocked(ui);
 let completed;next.finish().then(value=>{completed=value;});await ui.tick(350);assert.equal(completed,true);assert.equal(ui.node('#preloader').hidden,true);
});

test('beginning a new session cancels an earlier fade and reduced motion releases without a 300ms animation',async()=>{
 const ui=harness(),first=ui.api.begin();let outdated;first.finish().then(value=>{outdated=value;});await ui.tick(100);const current=ui.api.begin({message:'Новый запуск'});await ui.tick(350);assert.equal(outdated,false);assertBlocked(ui);assert.equal(current.active,true);
 const reduced=harness({reducedMotion:true}),run=reduced.api.begin();let result;run.finish().then(value=>{result=value;});await reduced.tick(32);assert.equal(result,true);assert.equal(reduced.node('#preloader').hidden,true);for(const content of reduced.content)assert.equal(content.inert,false);
});

test('asset loading waits for decode, rejects failed and timed-out images, and permits a real retry',async()=>{
 const ui=harness();let decode,loaded,rejected;
 const first=ui.api.loadImage('hero.png',{timeoutMs:100}).then(image=>{loaded=image;});const image=ui.images.at(-1);image.decode=()=>new Promise(resolve=>{decode=resolve;});image.onload();await ui.flush();assert.equal(loaded,undefined,'onload alone does not prove decoding finished');decode();await first;assert.equal(loaded,image);
 const failed=ui.api.loadImage('scene.png',{timeoutMs:100}).catch(error=>{rejected=error;});ui.images.at(-1).onerror(new Error('network'));await failed;assert.ok(rejected instanceof Error||rejected?.message);
 let expired;const timeout=ui.api.loadImage('scene.png',{timeoutMs:40}).catch(error=>{expired=error;});await ui.tick(40);await timeout;assert.ok(expired,'a stalled image must have a finite failure path');
 let retried;const retry=ui.api.loadImage('scene.png',{timeoutMs:100}).then(image=>{retried=image;});ui.images.at(-1).onload();await retry;assert.equal(retried,ui.images.at(-1));
});

test('font readiness is bounded and the boot watchdog presents retry instead of an endless overlay',async()=>{
 const ui=harness({fonts:{load:()=>new Promise(()=>{})}});let fontsReady=false;ui.api.waitForFonts().then(()=>{fontsReady=true;});await ui.tick(2499);assert.equal(fontsReady,false);await ui.tick(1);assert.equal(fontsReady,true);
 const stalled=harness();stalled.api.begin({retry(){}});await stalled.tick(45000);assertBlocked(stalled);assert.equal(stalled.node('#preloader-retry').hidden,false);assert.match(stalled.node('#preloader-label').textContent,/загруз|долго|время/i);
});
