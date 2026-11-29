/* Distance changes tile count, never the scale of a flame cell.
 * draw() uses LOCAL +X coordinates with the mouth baseline at (0,0).
 * The caller owns clearing, translation and rotation (geometry.angle radians).
 */
(function(root,factory){'use strict';const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;if(root)root.EmberDragonFlame=api;})(typeof window!=='undefined'?window:null,function(){
  'use strict';
  const path='assets/magic/dragon-flame-stream.png';
  const baselines=Object.freeze([
    Object.freeze([170.5,171,170.5,170,170,170]),
    Object.freeze([152.5,152.25,147.5,150.5,150.75,147.5]),
    Object.freeze([147,147,146,148,148,150])
  ]);
  const finite=(value,fallback)=>Number.isFinite(value)?value:fallback;
  const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
  function cell(image,column,row){
    const width=image.naturalWidth||image.width,height=image.naturalHeight||image.height;
    const x=Math.round(column*width/6),y=Math.round(row*height/3);
    return {x,y,width:Math.round((column+1)*width/6)-x,height:Math.round((row+1)*height/3)-y};
  }
  function geometry({source={},target={},modelSize=64,age=0,duration=1.68,flightDuration=.42,fadeDuration=.22,atlasWidth=1774,atlasHeight=887}={}){
    source={x:finite(source.x,0),y:finite(source.y,0)};target={x:finite(target.x,source.x),y:finite(target.y,source.y)};
    age=Math.max(0,finite(age,0));duration=Math.max(0,finite(duration,1.68));
    flightDuration=Math.max(.001,finite(flightDuration,.42));fadeDuration=Math.max(.001,finite(fadeDuration,.22));
    const dx=target.x-source.x,dy=target.y-source.y,fullLength=Math.hypot(dx,dy);
    const tileSize=clamp(finite(modelSize,64)*.6,24,56),length=fullLength*clamp(age/flightDuration,0,1);
    const alpha=clamp((duration-age)/fadeDuration,0,1),frame=Math.floor(age*12+1e-7)%6;
    const nominal=Math.max(1,finite(atlasWidth,1774))/6,scale=tileSize/nominal;
    const rect=cell({width:atlasWidth,height:atlasHeight},frame,1),bodyWidth=Math.max(1,(rect.width-16)*scale);
    const mouthWidth=Math.max(0,tileSize-32*scale),segments=[];
    // The body continues underneath both caps. Its opaque inset bands overlap
    // by one display pixel, so feathered atlas borders cannot open dark seams.
    for(let x=Math.max(0,mouthWidth-1);x<length-1e-7;x+=Math.max(1,bodyWidth-1)){
      const width=Math.min(bodyWidth,length-x);
      segments.push({kind:'body',row:1,x,width,sourceStart:8/rect.width,sourceFraction:width/scale/rect.width});
    }
    if(length>0){
      const mouth=cell({width:atlasWidth,height:atlasHeight},frame,0),width=Math.min(mouthWidth,length);
      segments.push({kind:'mouth',row:0,x:0,width,sourceStart:32/mouth.width,sourceFraction:width/scale/mouth.width});
      const tip=cell({width:atlasWidth,height:atlasHeight},frame,2),tipWidth=tip.width*scale,widthAtTip=Math.min(tipWidth,length);
      segments.push({kind:'tip',row:2,x:Math.max(0,length-tipWidth),width:widthAtTip,sourceStart:1-widthAtTip/tipWidth,sourceFraction:widthAtTip/tipWidth});
    }
    return {source,target,angle:Math.atan2(dy,dx),fullLength,length,thickness:tileSize,tileSize,
      width:Math.max(1,Math.ceil(length)),height:Math.ceil(tileSize*1.2),anchorY:tileSize*.6,
      alpha,frame,phase:age<flightDuration?'grow':age>duration-fadeDuration?'fade':'sustain',segments,atlasWidth,atlasHeight};
  }
  function draw(ctx,image,g,{age,reducedMotion=false}={}){
    if(!ctx||!image||!g||g.length<=0||g.alpha<=0)return false;
    const frame=reducedMotion?2:Number.isFinite(age)?Math.floor(Math.max(0,age)*12+1e-7)%6:g.frame;
    const scale=g.tileSize/((image.naturalWidth||image.width)/6);
    ctx.save();ctx.imageSmoothingEnabled=false;ctx.globalAlpha=g.alpha;
    ctx.beginPath();ctx.rect(0,-g.anchorY,g.length,g.height);ctx.clip();
    for(const segment of g.segments){
      const c=cell(image,frame,segment.row);
      // Inset sampling uses actual integer atlas cells, including the last
      // fractional-grid column. Source and destination retain one pixel scale.
      const start=segment.kind==='body'?8:segment.kind==='mouth'?32:c.width*(1-segment.sourceFraction);
      const width=Math.min(c.width-start,segment.width/scale);
      if(width<=0)continue;
      const baseline=baselines[segment.row][frame]/(887/3)*c.height;
      ctx.drawImage(image,c.x+start,c.y,width,c.height,segment.x,-baseline*scale,width*scale,c.height*scale);
    }
    ctx.restore();return true;
  }
  return Object.freeze({path,geometry,draw,cell});
});
