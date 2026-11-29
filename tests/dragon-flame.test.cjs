'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const flame=require('../dist/dragon-flame.js');
const dist=path.resolve(__dirname,'../dist');
const png=fs.readFileSync(path.join(dist,'assets/magic/dragon-flame-stream.png'));
const image={src:'assets/magic/dragon-flame-stream.png',width:png.readUInt32BE(16),height:png.readUInt32BE(20)};
const close=(a,b,message='geometry agrees')=>assert.ok(Math.abs(a-b)<1e-6,`${message}: ${a} vs ${b}`);
function geometry(distance,overrides={}){return flame.geometry({source:{x:20,y:40},target:{x:20+distance,y:40},modelSize:64,age:.8,...overrides});}
function context(){
 const draws=[],calls=[];
 const ctx={canvas:{width:2048,height:128},save(){},restore(){},beginPath(){},rect(...args){calls.push(['rect',...args]);},clip(){},translate(){},rotate(){},clearRect(){},drawImage(atlas,...args){
  assert.equal(atlas,image);assert.equal(args.length,8);assert.ok(args.every(Number.isFinite),'every source/destination coordinate is finite');
  const [sx,sy,sw,sh,dx,dy,dw,dh]=args;assert.ok(sx>=0&&sy>=0&&sw>0&&sh>0&&sx+sw<=image.width+1e-6&&sy+sh<=image.height+1e-6,'every crop stays inside the delivered atlas');assert.ok(dw>0&&dh>0);draws.push({sx,sy,sw,sh,dx,dy,dw,dh});
 }};
 return {ctx,draws,calls};
}
function assertConnected(g){
 const segments=g.segments.slice().sort((a,b)=>a.x-b.x);let end=0;
 for(const s of segments){assert.ok(s.x>=0&&s.width>0&&s.width<=Math.ceil(image.width/6)*g.tileSize/(image.width/6)+1e-6);assert.ok(s.x<=end+1e-6,'tiles must overlap or touch instead of leaving gaps');assert.ok(s.sourceStart>=0&&s.sourceFraction>0&&s.sourceStart+s.sourceFraction<=1+1e-6,'short tiles crop the source instead of stretching it');end=Math.max(end,s.x+s.width);}
 assert.ok(end>=g.length-1e-6,'the tiled stream reaches its visible endpoint');
}

test('the flame module exposes its browser API without a DOM and uses the delivered three-row atlas',()=>{
 const window={};vm.runInNewContext(fs.readFileSync(path.join(dist,'dragon-flame.js'),'utf8'),{window});assert.equal(typeof window.EmberDragonFlame.geometry,'function');assert.equal(typeof window.EmberDragonFlame.draw,'function');
 assert.equal(png.subarray(1,4).toString(),'PNG');assert.equal(png[25],6,'the atlas carries an alpha channel');
 const metadata=JSON.parse(fs.readFileSync(path.join(dist,'assets/magic/dragon-flame-stream.json'),'utf8'));assert.equal(metadata.columns,6);assert.equal(metadata.rows,3);assert.equal(metadata.direction,'right');assert.deepEqual([metadata.width,metadata.height],[image.width,image.height]);assert.deepEqual(['mouth','body','tip'].map(kind=>metadata.segments[kind].row),[0,1,2]);
});

test('near and far flames keep the same thickness and native tile scale, adding connected body tiles for distance',()=>{
 const near=geometry(105),far=geometry(630);close(near.fullLength,105);close(far.fullLength,630);close(near.length,105);close(far.length,630);close(near.thickness,far.thickness);close(near.tileSize,far.tileSize);assertConnected(near);assertConnected(far);
 assert.ok(far.segments.filter(s=>s.kind==='body').length>near.segments.filter(s=>s.kind==='body').length);
 for(const g of [near,far]){const {ctx,draws}=context();flame.draw(ctx,image,g,{age:.8});assert.ok(draws.length>=2);for(const draw of draws){close(draw.dw/draw.sw,draw.dh/draw.sh,'source pixels keep the same X/Y scale');close(draw.dw/draw.sw,g.tileSize/(image.width/6),'distance never changes the native pixel scale');assert.ok(draw.dw<=Math.ceil(image.width/6)*g.tileSize/(image.width/6)+1e-6,'no atlas cell stretches across the beam');}assert.ok(draws.some(d=>d.sy>=image.height/3&&d.sy<image.height*2/3),'the repeatable middle row is actually rendered');}
});

test('the same canonical right-facing artwork rotates toward current endpoints and remains finite at tiny or zero gaps',()=>{
 for(const target of [{x:330,y:180},{x:-250,y:90},{x:20,y:-110}]){const g=geometry(0,{target});close(g.fullLength,Math.hypot(target.x-20,target.y-40));close(g.angle,Math.atan2(target.y-40,target.x-20));close(g.source.x+Math.cos(g.angle)*g.fullLength,target.x);close(g.source.y+Math.sin(g.angle)*g.fullLength,target.y);assertConnected(g);}
 for(const distance of [0,.001,1,4,12]){const g=geometry(distance);for(const key of ['angle','fullLength','length','thickness','tileSize','width','height','anchorY','alpha'])assert.ok(Number.isFinite(g[key]),`${key} stays finite for gap ${distance}`);assert.ok(g.length>=0&&g.length<=distance+1e-6);assert.ok(g.segments.every(s=>s.x>=0&&s.width>0));const {ctx}=context();flame.draw(ctx,image,g,{age:.8});}
});

test('growth and the finite afterglow use supplied active time; six native frames stay within all three rows',()=>{
 const early=geometry(420,{age:0}),half=geometry(420,{age:.21}),full=geometry(420,{age:.42});assert.ok(early.length<half.length&&half.length<full.length);close(full.length,420);
 const fading=geometry(420,{age:1.58,duration:1.68,fadeDuration:.22});assert.ok(fading.alpha>0&&fading.alpha<1);assert.equal(geometry(420,{age:1.68,duration:1.68}).alpha,0);
 const rows=[new Set(),new Set(),new Set()];
 for(let step=0;step<90;step++){const age=.43+step*.01,g=geometry(420,{age}),again=geometry(420,{age});assert.deepEqual(g,again,'paused active time returns exactly the same shape/frame');assert.ok(Number.isInteger(g.frame)&&g.frame>=0&&g.frame<6);const {ctx,draws}=context();flame.draw(ctx,image,g,{age});for(const d of draws)rows[Math.min(2,Math.floor((d.sy+1)/(image.height/3)))].add(Math.round(d.sx/(image.width/6)));}
 for(const frames of rows)assert.deepEqual([...frames].sort((a,b)=>a-b),[0,1,2,3,4,5],'mouth, middle and tip each use all six native animation frames');
});
