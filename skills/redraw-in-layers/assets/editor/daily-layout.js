// Measure only the selected caption. All temporary rasters stay in this document.
const DailyLayout=(()=>{
"use strict";
const NS="http://www.w3.org/2000/svg";
const linear=Array.from({length:256},(_,i)=>{
  const c=i/255;return c<=.04045?c/12.92:((c+.055)/1.055)**2.4;
});
const luminance=(r,g,b)=>.2126*linear[r]+.7152*linear[g]+.0722*linear[b];
const ratio=(a,b)=>(Math.max(a,b)+.05)/(Math.min(a,b)+.05);
const inks=[{name:"米白",value:"#fff4db"},{name:"墨色",value:"#273b36"}];
const inkL=value=>luminance(...value.slice(1).match(/../g).map(x=>parseInt(x,16)));
function surface(w,h){
  const canvas=document.createElement("canvas");
  canvas.width=w;canvas.height=h;
  return canvas.getContext("2d",{willReadFrequently:true});
}
async function raster(root,w,h){
  root.setAttribute("width",w);root.setAttribute("height",h);
  const xml=new XMLSerializer().serializeToString(root);
  const url=URL.createObjectURL(new Blob([xml],{type:"image/svg+xml;charset=utf-8"}));
  try{
    const img=new Image();img.src=url;await img.decode();
    const ctx=surface(w,h);ctx.drawImage(img,0,0,w,h);
    return ctx;
  }finally{URL.revokeObjectURL(url);}
}
// The album has separate character layers. Work on a disposable render copy,
// keeping its definitions and parent transforms, including any portrait offsets.
async function subjectMask(root,id,w,h){
  const subject=id&&root.getElementById(id);
  if(!subject)return null;
  for(let n=subject;n&&n!==root;n=n.parentNode){
    for(const other of [...n.parentNode.children])
      if(other!==n&&other.localName!=="defs")other.remove();
  }
  const k=Math.min(1,480/Math.max(w,h));
  w=Math.max(1,Math.round(w*k));h=Math.max(1,Math.round(h*k));
  const ctx=await raster(root,w,h);
  return {w,h,pixels:ctx.getImageData(0,0,w,h).data};
}
function touchesSubject(bb,mask){
  if(!mask)return false;
  const {w,h,pixels}=mask;
  const margin=Math.max(1,(bb.b-bb.t)*h*.45);
  const l=Math.max(0,Math.floor(bb.l*w-margin)),r=Math.min(w,Math.ceil(bb.r*w+margin));
  const t=Math.max(0,Math.floor(bb.t*h-margin)),b=Math.min(h,Math.ceil(bb.b*h+margin));
  let occupied=0;
  for(let y=t;y<b;y++)for(let x=l;x<r;x++){
    if(pixels[4*(y*w+x)+3]>=160)occupied++;
  }
  return occupied>Math.max(1,(r-l)*(b-t)*.01);
}
async function background(root,w,h,subject){
  const ctx=await raster(root,w,h);
  const pixels=ctx.getImageData(0,0,w,h).data;
  const light=new Float32Array(w*h);
  for(let s=0,i=0;i<light.length;i++,s+=4){
    light[i]=pixels[s+3]<250?-1:luminance(pixels[s],pixels[s+1],pixels[s+2]);
  }
  const mask=await subjectMask(root,subject,w,h);
  return {canvas:ctx.canvas,w,h,light,mask};
}
function corners(box,m){
  const {x,y,width:w,height:h}=box;
  return [[x,y],[x+w,y],[x+w,y+h],[x,y+h]].map(([a,b])=>new DOMPoint(a,b).matrixTransform(m));
}
function bounds(points){
  const xs=points.map(p=>p.x),ys=points.map(p=>p.y);
  return {l:Math.min(...xs),r:Math.max(...xs),t:Math.min(...ys),b:Math.max(...ys)};
}
function transformEdit(edit){
  const {dx=0,dy=0,angle=0,scale=100,px=0,py=0}=edit;
  return new DOMMatrix().translate(dx,dy).translate(px,py).rotate(angle).scale(scale/100).translate(-px,-py);
}
// Measure at the analysis resolution. Text metrics in a scaled-down SVG can
// change with viewport width and otherwise move the same preset between devices.
function geometry(node,otherNodes,view,w,h){
  const root=document.createElementNS(NS,"svg");
  root.setAttribute("viewBox",view.join(" "));
  root.setAttribute("width",w);root.setAttribute("height",h);
  root.setAttribute("aria-hidden","true");
  root.style.cssText="visibility:hidden;position:fixed;inset:0 auto auto 0;pointer-events:none";
  for(const n of [node,...otherNodes])root.append(n.cloneNode(true));
  document.body.append(root);
  try{
    const text=root.firstElementChild;
    const box=text.getBBox(),screen=root.getBoundingClientRect();
    const others=Array.from(root.children).slice(1).map(n=>{
      const r=n.getBoundingClientRect();
      return {l:(r.left-screen.left)/w,r:(r.right-screen.left)/w,
        t:(r.top-screen.top)/h,b:(r.bottom-screen.top)/h};
    }).filter(r=>r.l<r.r&&r.t<r.b);
    return {box,others};
  }finally{root.remove();}
}
function placements(box,edit,view,circle){
  const [x,y,w,h]=view;
  const bb=bounds(corners(box,transformEdit(edit)));
  const k=Math.min(1,w*(circle?.67:.86)/Math.max(.01,bb.r-bb.l),h*(circle?.18:.24)/Math.max(.01,bb.b-bb.t));
  const adjusted={...edit};
  if(k<1){
    adjusted.scale=Math.max(10,Math.floor((edit.scale||100)*k));
    adjusted.px??=box.x+box.width/2;
    adjusted.py??=box.y+box.height/2;
  }
  const pos=bounds(corners(box,transformEdit(adjusted)));
  const fix=v=>Number(v.toFixed(3));
  return [edit,...(circle?[.26,.5,.74]:[.145,.5,.855]).map(f=>({
    ...adjusted,dx:fix((adjusted.dx||0)+x+w/2-(pos.r+pos.l)/2),
    dy:fix((adjusted.dy||0)+y+h*f-(pos.t+pos.b)/2)
  }))];
}
function outside(p,circle){
  if(p.x<0||p.x>1||p.y<0||p.y>1)return true;
  return circle&&Math.hypot(p.x-.5,p.y-.5)>.5;
}
function regionQuality(bb,bg){
  const {w,h,light}=bg;
  const x0=Math.max(0,Math.floor(bb.l*w)),x1=Math.min(w-1,Math.ceil(bb.r*w));
  const y0=Math.max(0,Math.floor(bb.t*h)),y1=Math.min(h-1,Math.ceil(bb.b*h));
  let edges=0,n=0;
  for(let y=y0;y<y1;y+=2)for(let x=x0;x<x1;x+=2){
    const i=y*w+x,a=light[i],b=light[i+1],c=light[i+w];
    if(Math.min(a,b,c)<0)continue;
    edges+=Math.abs(a-b)+Math.abs(a-c);n++;
  }
  return n?edges/n:0;
}
async function measure(node,box,edit,view,circle,bg,others){
  const [x,y,w,h]=view;
  const points=corners(box,transformEdit(edit)).map(p=>({x:(p.x-x)/w,y:(p.y-y)/h}));
  const bb=bounds(points);
  const cut=points.some(p=>outside(p,circle));
  const overlap=others.some(r=>bb.r>r.l&&bb.l<r.r&&bb.b>r.t&&bb.t<r.b);
  const glyph=document.createElementNS(NS,"svg");
  glyph.setAttribute("viewBox",view.join(" "));
  const text=node.cloneNode(true);
  text.setAttribute("transform",transformEdit(edit).toString());
  text.setAttribute("stroke","none");
  glyph.append(text);
  const ctx=await raster(glyph,bg.w,bg.h);
  // Sample solid strokes, never anti-aliased edge colors. Keep transparencies unknown.
  const l=Math.max(0,Math.floor(bb.l*bg.w)-3),t=Math.max(0,Math.floor(bb.t*bg.h)-3);
  const rw=Math.min(bg.w,Math.ceil(bb.r*bg.w)+3)-l,rh=Math.min(bg.h,Math.ceil(bb.b*bg.h)+3)-t;
  const colors=[{value:node.getAttribute("fill")||"#000000"},...inks].map(c=>({...c,light:inkL(c.value),weak:0,sum:0}));
  let samples=0,visible=0;
  if(rw>0&&rh>0){
    const data=ctx.getImageData(l,t,rw,rh).data;
    for(let i=0;i<rw*rh;i++){
      if(data[4*i+3]<200)continue;
      const xx=l+i%rw,yy=t+Math.floor(i/rw);
      if(circle&&Math.hypot(xx/bg.w-.5,yy/bg.h-.5)>.5)continue;
      visible++;
      const lum=bg.light[yy*bg.w+xx];
      if(lum<0)continue;
      samples++;
      for(const c of colors){
        const contrast=ratio(lum,c.light);c.sum+=contrast;if(contrast<3)c.weak++;
      }
    }
  }
  for(const c of colors){c.low=samples?c.weak/samples:1;c.avg=samples?c.sum/samples:0;}
  const [ink,...options]=colors;
  options.sort((a,b)=>a.weak-b.weak||b.avg-a.avg);
  const unknown=samples<12||samples<visible*.85;
  const swap=!unknown&&!cut&&ink.low>.01&&options[0].low<ink.low-.01?options[0]:null;
  return {edit,bb,cut,overlap,near:touchesSubject(bb,bg.mask),unknown,swap,samples,visible,ink,texture:regionQuality(bb,bg),canvas:ctx.canvas};
}
function paint(canvas,result,bg,circle){
  const ctx=canvas.getContext("2d");
  const w=canvas.width,h=canvas.height;
  // A portrait squeezed into a landscape thumbnail makes the caption disappear.
  // Center the crop on the actual strokes, keeping wide text and round avatars intact.
  const {bb}=result;
  const k=Math.min(w/bg.w,h/(bg.h*(circle?1:Math.max(.01,(bb.b-bb.t)*1.35))));
  const dw=k*bg.w,dh=k*bg.h;
  const y=dh<=h?(h-dh)/2:Math.max(h-dh,Math.min(0,h/2-dh*(bb.b+bb.t)/2));
  ctx.clearRect(0,0,w,h);ctx.save();
  if(circle){ctx.beginPath();ctx.arc(w/2,h/2,dh/2,0,Math.PI*2);ctx.clip();}
  for(const layer of [bg.canvas,result.canvas])ctx.drawImage(layer,(w-dw)/2,y,dw,dh);
  ctx.restore();
}
function recommend(candidates){
  // Prefer safe, unobstructed positions. For similar contrast, favor quieter backgrounds.
  const usable=candidates.filter(c=>!c.cut&&!c.overlap&&!c.near&&!c.unknown&&c.ink.low<.1);
  return usable.sort((a,b)=>Math.floor(a.ink.low*100)-Math.floor(b.ink.low*100)
    ||Math.round(a.texture*1000)-Math.round(b.texture*1000)||b.ink.avg-a.ink.avg)[0];
}
async function analyze(node,edit,view,circle,bg,otherNodes){
  const {box,others}=geometry(node,otherNodes,view,bg.w,bg.h);
  const [current,...choices]=await Promise.all(placements(box,edit,view,circle).map(v=>measure(node,box,v,view,circle,bg,others)));
  return {current,choices,recommended:recommend(choices)};
}
return {analyze,background,paint,raster};
})();
