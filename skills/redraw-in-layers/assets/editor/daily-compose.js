// Poses are in the layer's own coordinates. "carry" holds only the affine
// changes inherited from upstream objects, before the layer's own SVG transform.
const DailyCompose=(()=>{
"use strict";
const I=[1,0,0,1,0,0];
const finite=m=>[m.a,m.b,m.c,m.d,m.e,m.f].every(Number.isFinite);
const modes=["move","attach","floor"];
const pivots={
  "layer-boat":[448,366],"layer-wake":[448,366],"layer-glass":[798,641],"layer-straw":[846,350],
  "layer-slice":[676,281],"layer-lemons":[362,686],"layer-shadow":[798,641],"layer-coaster":[798,641]
};
const modesByLayer={"layer-wake":"floor","layer-straw":"attach","layer-slice":"attach","layer-shadow":"floor","layer-coaster":"floor"};
function validCarry(v){
  return Array.isArray(v)&&v.length===6&&v.every(n=>Number.isFinite(n)&&Math.abs(n)<=1e7)
    &&Math.abs(v[0]*v[3]-v[1]*v[2])>1e-10;
}
function validate(base,d){
  if(d.motion===undefined)return;
  if(!d.motion||typeof d.motion!=="object"||Array.isArray(d.motion))throw Error("跟随方式无效");
  const links=DailySpace.links(base,d);
  for(const [id,mode] of Object.entries(d.motion)){
    if(!base.getElementById(id)||!links.has(id)||!modes.includes(mode))throw Error("物件的跟随方式无效");
  }
}
function original(node){
  const list=node?.transform?.baseVal;
  let m=new DOMMatrix();
  for(let i=0;list&&i<list.numberOfItems;i++)m=m.multiply(list.getItem(i).matrix);
  return m;
}
function point(m,p){
  const q=new DOMPoint(...p).matrixTransform(m);
  return [q.x,q.y];
}
function shift(v){return new DOMMatrix().translate(v.dx||0,v.dy||0);}
function matrix(node,v){
  const x=v.px||0,y=v.py||0,s=(v.scale||100)/100;
  let m=shift(v);
  if(v.carry)m=m.multiply(new DOMMatrix(v.carry));
  return m.multiply(original(node)).translate(x,y).rotate(v.angle||0).skewX(v.lean||0)
    .scale(s*(v.widthPct||100)/100*(v.flip?-1:1),s).translate(-x,-y);
}
// Decompose the change from the original artwork in the *same* frame,
// including inherited pose. Width is along the transformed horizontal axis;
// height is perpendicular to that axis, so shear alone leaves both unchanged.
function effective(node,v,layout){
  const basis=layout.multiply(original(node));
  const m=layout.multiply(matrix(node,v)).multiply(basis.inverse());
  const det=m.a*m.d-m.b*m.c,sx=Math.hypot(m.a,m.b);
  if(!finite(m)||!det||!sx)return null;
  const sy=Math.abs(det)/sx,dir=Math.sign(det);
  const angle=Math.atan2(m.b*dir,m.a*dir)*180/Math.PI;
  const skew=Math.atan((m.a*m.c+m.b*m.d)/det)*180/Math.PI;
  const trim=x=>Number(x.toFixed(4));
  // Ratio of the largest to smallest directional scale, independent of
  // orientation, mirroring and uniform zoom. Skew also changes this ratio.
  const norm=(m.a*m.a+m.b*m.b+m.c*m.c+m.d*m.d)/(2*Math.abs(det));
  const stretch=norm+Math.sqrt(Math.max(0,norm*norm-1));
  return {widthPct:trim(100*sx),heightPct:trim(100*sy),angleDeg:trim(angle),leanDeg:trim(skew),
    stretchRatio:trim(stretch),equivalentScalePct:trim(100*Math.sqrt(Math.abs(det))),
    mirror:det<0,distorted:Math.abs(sx/sy-1)>.00005||Math.abs(skew)>.005};
}
function coords(text,length=2){
  const v=text?.trim().split(/[ ,]+/).map(Number);
  return v?.length===length&&v.every(Number.isFinite)?v:null;
}
function pivot(node,coast){
  const p=coords(node.dataset.pivot)||coords(node.dataset.contact)||(coast&&pivots[node.id]);
  if(p)return p;
  const hint=node.firstElementChild?.matches("image")&&coords(node.dataset.bbox,4);
  if(hint&&hint[2]>0&&hint[3]>0)return point(original(node.firstElementChild),[hint[0]+hint[2]/2,hint[1]+hint[3]/2]);
  const box=node.getBBox();
  return [box.x+box.width/2,box.y+box.height/2];
}
function hasPose(v){
  return !!(v.angle||v.flip||v.lean||v.scale&&v.scale!==100||v.widthPct&&v.widthPct!==100);
}
function compact(d,id,v){
  if(Object.keys(v).length)d.edits[id]=v;else delete d.edits[id];
}
function mode(base,d,id,parent,coast){
  if(!parent)return null;
  const node=base.getElementById(id);
  if(!node)return "move"; // Studio captions retain their own typesetting.
  if(Object.hasOwn(d.motion||{},id))return d.motion[id];
  if(parent!==node.dataset.follow)return "move";
  const hint=node.dataset.followMode;
  return modes.includes(hint)?hint:coast&&modesByLayer[id]||"move";
}
function clearMode(d,id){
  if(!d.motion)return;
  delete d.motion[id];
  if(!Object.keys(d.motion).length)delete d.motion;
}
// Each edge is evaluated in artboard space. A floor edge inherits size
// about the contact point, but keeps its facing, shear and angle.
function pose(base,d,id,patch,anchor,layout,coast){
  const node=base.getElementById(id),before=d.edits[id]||{};
  const v={...before,...patch};
  for(const [key,value] of Object.entries({angle:0,scale:100,flip:0,widthPct:100,lean:0})){
    if(v[key]===value)delete v[key];
  }
  const center=before.px===undefined?anchor:[before.px,before.py];
  if(hasPose(v))[v.px,v.py]=center;
  else {delete v.px;delete v.py;}
  const links=DailySpace.links(base,d),updates=[[id,v]];
  if([...links.values()].includes(id)){
    const world=layout(id).multiply(matrix(node,before));
    const delta=layout(id).multiply(matrix(node,v)).multiply(world.inverse());
    const [x,y]=point(world,center);
    const ratio=(v.scale||100)/(before.scale||100);
    const floor=new DOMMatrix().translate(x,y).scale(ratio*(v.widthPct||100)/(before.widthPct||100),ratio).translate(-x,-y);
    const transforms=new Map([[id,delta]]);
    for(const [parent,m] of transforms){
      for(const [key,target] of links){
        if(target!==parent)continue;
        const kind=mode(base,d,key,target,coast);
        if(kind==="move")continue;
        const inherited=kind==="floor"?floor:m;
        const child={...d.edits[key]},local=layout(key).multiply(shift(child));
        const carry=local.inverse().multiply(inherited).multiply(local).multiply(new DOMMatrix(child.carry||I));
        const values=[carry.a,carry.b,carry.c,carry.d,carry.e,carry.f].map(n=>Number(n.toFixed(10)));
        if(!finite(inherited)||!validCarry(values))return false;
        if(values.every((n,i)=>Math.abs(n-I[i])<1e-7))delete child.carry;
        else child.carry=values;
        updates.push([key,child]);
        transforms.set(key,inherited);
      }
    }
  }
  for(const [key,edit] of updates)compact(d,key,edit);
  return true;
}

// One alpha mask per measured layer already exists in DailySpace. Keep a
// reference only for the current view. Use a two-pass 8-neighbor distance
// transform on in-frame silhouettes; do not treat box overlap as contact.
function pair(sample,id,other){
  if(!sample||!id||!other||id===other)return null;
  const {layers,width:w,height:h,circle}=sample;
  const a=layers.find(o=>o.id===id),b=layers.find(o=>o.id===other);
  if(!a||!b)return null;
  const dist=new Float32Array(w*h).fill(Infinity);
  let countA=0,countB=0,both=0;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    if(circle&&((x+.5)/w-.5)**2+((y+.5)/h-.5)**2>.25)continue;
    const i=y*w+x;
    if(a.alpha[i]>=128){countA++;dist[i]=0;}
    if(b.alpha[i]>=128){countB++;if(!dist[i])both++;}
  }
  if(!countA||!countB)return null;
  const fore=layers.indexOf(a)<layers.indexOf(b);
  if(both)return {front:fore?id:other,back:fore?other:id,overlap:both/(fore?countB:countA),gap:0};
  const diag=Math.SQRT2;
  for(let i=0;i<dist.length;i++){
    const x=i%w;
    if(x)dist[i]=Math.min(dist[i],dist[i-1]+1);
    if(i>=w)dist[i]=Math.min(dist[i],dist[i-w]+1,x?dist[i-w-1]+diag:Infinity,x<w-1?dist[i-w+1]+diag:Infinity);
  }
  let gap=Infinity;
  for(let i=dist.length-1;i>=0;i--){
    const x=i%w;
    if(x<w-1)dist[i]=Math.min(dist[i],dist[i+1]+1);
    if(i<dist.length-w)dist[i]=Math.min(dist[i],dist[i+w]+1,x?dist[i+w-1]+diag:Infinity,x<w-1?dist[i+w+1]+diag:Infinity);
    if(b.alpha[i]>=128&&(!circle||((x+.5)/w-.5)**2+((Math.floor(i/w)+.5)/h-.5)**2<=.25))gap=Math.min(gap,dist[i]);
  }
  return {overlap:0,gap:Math.max(0,gap-1)/w};
}
// Art-directed examples use contact points, not bounding-box centers.
// Keep the glass upright. A cup on a table can have a tilted straw.
const coastPlans=[
  ["杯子特写","放大杯子，柠檬后退",[
    ["glass",698,645,115],["lemons",286,684,87,-11],["boat",191,409,109,0,1],["straw",-12]
  ]],
  ["近果远杯","近处放大，后排缩小",[
    ["glass",384,612,69],["lemons",826,671,138,9,1],["boat",849,367,105],["straw",6]
  ]],
  ["右侧留白","杯子和柠檬靠左成组",[
    ["glass",228,662,81],["lemons",566,672,87,-9],["boat",544,365,82,0,1],["straw",12]
  ]]
];
const albumPlans={
  "layer-cat":[
    ["向右看","换到墙左侧，朝向画内",[["layer-cat",288,477,82,0,1]]],
    ["正中近景","放大主角，脚下不动",[["layer-cat",468,477,123]]],
    ["海天留白","缩小主角，露出远景",[["layer-cat",714,477,71]]]
  ],
  "winter-pet":[
    ["朝向右侧","让视线指向雪谷",[["winter-pet",431,897,76,0,1]]],
    ["仰望初雪","放大主角和雪花",[["winter-pet",897,910,139]]],
    ["雪谷远景","缩小主角，露出山谷",[["winter-pet",1048,772,70]]]
  ],
  "paper-pet":[
    ["对望","让小鸟从右上方飞来",[["paper-pet",527,857,112,0,1],["paper-bird",908,387,115,-16,1]]],
    ["靠近","拉近小鸟与小满",[["paper-pet",1078,866,139],["paper-bird",744,533,126,20]]],
    ["雪坡远景","拉开间距，让出雪地",[["paper-pet",1136,754,79],["paper-bird",642,415,83,-6]]]
  ]
};
return {matrix,point,pivot,pose,effective,mode,clearMode,validate,validCarry,hasPose,pair,coastPlans,albumPlans,modes};
})();
