/* Shared startup screen. Progress advances only at completed loading stages. */
(function(host,factory){
  'use strict';
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(host)host.EmberPreloader=api.create({window:host,document:host.document});
})(typeof window!=='undefined'?window:null,function(){
  'use strict';
  function create({window:win,document:doc,timeoutMs=45000,fadeMs=300}={}){
    const root=doc?.querySelector('#preloader');
    const label=doc?.querySelector('#preloader-label');
    const bar=doc?.querySelector('#preloader-bar');
    const fill=doc?.querySelector('#preloader-fill');
    const percent=doc?.querySelector('#preloader-percent');
    const retryButton=doc?.querySelector('#preloader-retry');
    const contents=Array.from(doc?.querySelectorAll('[data-preloader-content]')||[]);
    const originals=contents.map(element=>({element,inert:element.inert,busy:element.getAttribute('aria-busy')}));
    const schedule=(callback,delay)=>win.setTimeout(callback,delay);
    const cancel=id=>{if(id!==null)win.clearTimeout(id);};
    let current=null,sequence=0,watchdog=null,fade=null,settleFinish=null;
    function block(blocked){
      for(const original of originals){
        original.element.inert=blocked?true:original.inert;
        if(blocked)original.element.setAttribute('aria-busy','true');
        else if(original.busy===null)original.element.removeAttribute('aria-busy');
        else original.element.setAttribute('aria-busy',original.busy);
      }
    }
    function begin({retry=()=>win.location.reload(),message='Готовим приключение…'}={}){
      cancel(watchdog);cancel(fade);watchdog=fade=null;
      if(settleFinish){settleFinish(false);settleFinish=null;}
      const run={id:++sequence,value:0,state:'loading',retry};current=run;
      if(root){root.hidden=false;root.dataset.state='loading';root.classList.remove('is-leaving');}
      if(retryButton){retryButton.hidden=true;retryButton.disabled=false;}
      block(true);
      const session={
        get active(){return current===run&&run.state!=='error'&&run.state!=='hidden';},
        progress(value,text){
          if(!session.active||run.state!=='loading')return;
          if(Number.isFinite(value))run.value=Math.max(run.value,Math.min(99,Math.max(0,Math.round(value))));
          if(label&&text)label.textContent=text;
          if(fill)fill.style.width=run.value+'%';
          if(percent)percent.textContent=run.value+'%';
          bar?.setAttribute('aria-valuenow',String(run.value));
        },
        finish(){
          if(!session.active)return Promise.resolve(false);
          if(run.finishing)return run.finishing;
          cancel(watchdog);watchdog=null;run.state='complete';run.value=100;
          if(root)root.dataset.state='complete';
          if(label)label.textContent='Приключение готово';
          if(fill)fill.style.width='100%';
          if(percent)percent.textContent='100%';
          bar?.setAttribute('aria-valuenow','100');
          root?.classList.add('is-leaving');
          run.finishing=new Promise(resolve=>{
            settleFinish=resolve;
            const reveal=()=>{
              fade=null;settleFinish=null;
              if(current!==run){resolve(false);return;}
              if(root)root.hidden=true;
              run.state='hidden';block(false);resolve(true);
            };
            if(!root||win.matchMedia?.('(prefers-reduced-motion: reduce)').matches)reveal();
            else fade=schedule(reveal,fadeMs);
          });
          return run.finishing;
        },
        fail(text='Не удалось загрузить игру. Проверь соединение и попробуй ещё раз.'){
          if(current!==run||run.state==='hidden'||run.state==='error')return;
          cancel(watchdog);cancel(fade);watchdog=fade=null;
          if(settleFinish){settleFinish(false);settleFinish=null;}
          run.state='error';
          if(root){root.hidden=false;root.dataset.state='error';root.classList.remove('is-leaving');}
          if(label)label.textContent=text;
          if(retryButton){retryButton.hidden=false;retryButton.disabled=false;retryButton.focus?.({preventScroll:true});}
          block(true);
        }
      };
      run.session=session;session.progress(0,message);
      if(root)watchdog=schedule(()=>session.fail('Загрузка заняла слишком много времени. Проверь соединение и повтори.'),timeoutMs);
      return session;
    }
    retryButton?.addEventListener('click',()=>{
      if(current?.state!=='error'||retryButton.disabled)return;
      retryButton.disabled=true;
      try{current.retry();}catch{retryButton.disabled=false;}
    });
    function loadImage(path,{timeoutMs=15000}={}){
      return new Promise((resolve,reject)=>{
        const image=new win.Image();let done=false;
        const finish=(error)=>{
          if(done)return;done=true;cancel(timer);image.onload=image.onerror=null;
          if(error)reject(error);else resolve(image);
        };
        const timer=schedule(()=>finish(new Error('Image load timed out: '+path)),timeoutMs);
        image.onload=()=>{
          if(typeof image.decode==='function')Promise.resolve().then(()=>image.decode()).then(()=>finish(),()=>finish(new Error('Image decode failed: '+path)));
          else finish();
        };
        image.onerror=()=>finish(new Error('Image load failed: '+path));image.src=path;
      });
    }
    async function waitForFonts(){
      if(!doc?.fonts?.load)return;
      let timer;
      try{
        const faces=[...['500','600','700'].map(weight=>weight+' 24px "Cormorant Garamond"'),...['400','500','600','700','800'].map(weight=>weight+' 14px Manrope')];
        await Promise.race([
          Promise.allSettled(faces.map(font=>doc.fonts.load(font))),
          new Promise(resolve=>{timer=schedule(resolve,2500);})
        ]);
      }catch{}finally{cancel(timer);}
    }
    if(root)begin();
    return Object.freeze({begin,loadImage,waitForFonts});
  }
  return Object.freeze({create});
});
