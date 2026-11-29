'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const http=require('node:http');
const path=require('node:path');
const playwright=require('playwright');

const root=path.resolve(__dirname,'../dist');
const fixture='<!doctype html><meta charset="utf-8"><style>body{margin:20px;background:#102521;color:#eee;font:16px sans-serif}canvas{display:block;background:#193c35;margin-bottom:12px}</style><p>Ближняя дистанция</p><canvas id="near" width="620" height="140"></canvas><p>Дальняя дистанция</p><canvas id="far" width="620" height="140"></canvas><script src="/dragon-flame.js"></script>';
const server=http.createServer((req,res)=>{
  const pathname=new URL(req.url,'http://localhost').pathname;
  if(pathname==='/__flame-test'){res.setHeader('Content-Type','text/html');res.end(fixture);return;}
  const file=path.resolve(root,'.'+pathname);
  if(!file.startsWith(root+path.sep)||!fs.existsSync(file)){res.writeHead(404);res.end();return;}
  res.setHeader('Content-Type',path.extname(file)==='.js'?'text/javascript':'image/png');
  fs.createReadStream(file).pipe(res);
});

(async()=>{
  await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
  try{
    const engines=(process.env.EMBER_BROWSER_ENGINES||'chromium,webkit').split(',');
    for(const name of engines){
      const browser=await playwright[name].launch({headless:true});
      try{
        const page=await browser.newPage({viewport:{width:680,height:450},deviceScaleFactor:1});
        const errors=[];page.on('pageerror',error=>errors.push(error.message));
        await page.goto('http://127.0.0.1:'+server.address().port+'/__flame-test');
        const result=await page.evaluate(async()=>{
          const image=new Image();image.src='/assets/magic/dragon-flame-stream.png';await image.decode();
          const api=window.EmberDragonFlame;
          const samples=[];
          function render(id,distance,age){
            const canvas=document.getElementById(id),ctx=canvas.getContext('2d');
            ctx.clearRect(0,0,canvas.width,canvas.height);
            const g=api.geometry({source:{x:0,y:0},target:{x:distance,y:0},modelSize:64,age,duration:1.68,flightDuration:.42,fadeDuration:.22});
            ctx.save();ctx.translate(20,70);api.draw(ctx,image,g,{age,reducedMotion:false});ctx.restore();
            const pixels=ctx.getImageData(0,0,canvas.width,canvas.height).data;
            let opaque=0,holes=0,pastTarget=0;
            for(let x=0;x<canvas.width;x++){
              let column=0;
              for(let y=0;y<canvas.height;y++)column=Math.max(column,pixels[(y*canvas.width+x)*4+3]);
              if(column>32)opaque++;
              if(x>=24&&x<Math.floor(20+g.length)-4&&column<=32)holes++;
              if(x>Math.ceil(20+g.length)+1&&column>32)pastTarget++;
            }
            return {distance,age,length:g.length,thickness:g.thickness,alpha:g.alpha,opaque,holes,pastTarget};
          }
          for(const distance of [8,36,144,540])for(let frame=0;frame<6;frame++)samples.push(render('far',distance,.5001+frame/12));
          const growing=render('far',540,.1),faded=render('far',540,1.68),zero=render('far',0,.7);
          render('near',36,.7);render('far',540,.7);
          return {width:image.width,height:image.height,samples,growing,faded,zero};
        });
        assert.deepEqual(errors,[]);
        assert.equal(result.width,1774);assert.equal(result.height,887);
        for(const sample of result.samples){
          assert.ok(sample.opaque>0,name+': invisible flame '+JSON.stringify(sample));
          assert.equal(sample.holes,0,name+': disconnected flame '+JSON.stringify(sample));
          assert.equal(sample.pastTarget,0,name+': flame extends through target '+JSON.stringify(sample));
          assert.equal(sample.thickness,result.samples[0].thickness,name+': distance changes flame thickness');
        }
        assert.ok(result.growing.length>0&&result.growing.length<540);
        assert.equal(result.faded.opaque,0,name+': expired flame remains visible');
        assert.equal(result.zero.opaque,0,name+': zero-distance flame remains visible');
        await page.screenshot({path:'/tmp/ember-dragon-flame-'+name+'.png'});
        console.log(name+': continuous flame, 4 distances × 6 frames, growth and fade OK');
      }finally{await browser.close();}
    }
  }finally{server.close();}
})().catch(error=>{console.error(error);process.exitCode=1;server.close();});
