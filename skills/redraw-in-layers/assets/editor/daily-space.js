// Independent objects are top-level drawable layers. An edit dependency is
// only a hint. Only an explicit follow link propagates a change in pose.
const DailySpace=(()=>{
"use strict";
const tags="g,path,rect,ellipse,circle,line,polygon,polyline,text,image,use";
const drawable=n=>n?.matches(tags)&&!!n.id;
const locked=n=>!!(n?.closest('[data-locked="true"]')||n?.querySelector('[data-locked="true"]'));
const movable=n=>drawable(n)&&!locked(n);
const parts=root=>[...root.children].filter(drawable);
const orderable=n=>movable(n)&&!n.hasAttribute("data-scene");
function links(root,d){
  const objects=parts(root).filter(movable);
  const parents=new Set(objects.map(o=>o.id)),ids=new Set([...parents,...d.labels.map(l=>l.id)]);
  const map=new Map();
  for(const node of objects)if(node.dataset.follow&&!locked(root.getElementById(node.dataset.follow)))map.set(node.id,node.dataset.follow);
  if(d.follow!==undefined){
    if(!d.follow||typeof d.follow!=="object"||Array.isArray(d.follow))throw Error("联动记录无效");
    for(const [key,value] of Object.entries(d.follow)){
      if(!ids.has(key)||typeof value!=="string")throw Error("联动物件不可用");
      if(value==="")map.delete(key);else map.set(key,value);
    }
  }
  const done=new Set();
  for(const [key,target] of map){
    if(!parents.has(target))throw Error("联动目标不存在或已锁定");
    const path=new Set();
    for(let id=key;map.has(id)&&!done.has(id);id=map.get(id)){
      if(path.has(id))throw Error("不能让两个物件互相跟随");
      path.add(id);
    }
    for(const id of path)done.add(id);
  }
  return map;
}
function validate(root,d){
  links(root,d);
  if(d.stack===undefined)return;
  const allowed=new Set([...parts(root).filter(orderable).map(n=>n.id),...d.labels.map(n=>n.id)]);
  if(!Array.isArray(d.stack)||d.stack.length>allowed.size||new Set(d.stack).size!==d.stack.length
    ||d.stack.some(id=>!allowed.has(id)))throw Error("画稿里的物件顺序无效");
}
function ordered(nodes,d){
  if(!d.stack?.length)return nodes;
  const byId=new Map(nodes.map(n=>[n.id,n]));
  const wanted=d.stack.map(id=>byId.get(id)).filter(Boolean);
  const changed=new Set(wanted);
  let index=0;
  return nodes.map(n=>changed.has(n)?wanted[index++]:n);
}
function arrange(root,d){
  if(!d.stack?.length)return;
  const original=parts(root),order=ordered(original,d);
  const slots=original.map((n,i)=>{
    if(n===order[i])return;
    const marker=document.createComment("");n.replaceWith(marker);return marker;
  });
  slots.forEach((s,i)=>s?.replaceWith(order[i]));
}
function family(map,id){
  const set=new Set([id]);
  for(const parent of set)for(const [child,leader] of map)if(leader===parent)set.add(child);
  return set;
}
function unlink(d,id){
  DailyCompose.clearMode(d,id);
  if(d.follow){
    for(const [child,parent] of Object.entries(d.follow))if(child===id||parent===id){
      delete d.follow[child];DailyCompose.clearMode(d,child);
    }
    if(!Object.keys(d.follow).length)delete d.follow;
  }
  if(d.stack){d.stack=d.stack.filter(key=>key!==id);if(!d.stack.length)delete d.stack;}
}
function bounds(root,node){
  const raster=node.matches('g[data-layer="true"]')&&node.children.length===1&&node.firstElementChild.matches("image");
  const hint=raster&&node.dataset.bbox?.trim().split(/[ ,]+/).map(Number);
  const source=hint?.length===4&&hint.every(Number.isFinite)&&hint[2]>0&&hint[3]>0?node.firstElementChild:node;
  const {x,y,width:w,height:h}=source!==node?{x:hint[0],y:hint[1],width:hint[2],height:hint[3]}:node.getBBox();
  const m=root.getScreenCTM().inverse().multiply(source.getScreenCTM());
  const pts=[[x,y],[x+w,y],[x+w,y+h],[x,y+h]].map(([a,b])=>new DOMPoint(a,b).matrixTransform(m));
  const l=Math.min(...pts.map(p=>p.x)),t=Math.min(...pts.map(p=>p.y));
  const r=Math.max(...pts.map(p=>p.x)),b=Math.max(...pts.map(p=>p.y));
  return {x:l,y:t,w:r-l,h:b-t,cx:(l+r)/2,cy:(t+b)/2};
}
// Preserve parent transforms, gradients and clipping. Do not copy other
// bitmap layers into each thumbnail. The source on the artboard stays intact.
function isolated(root,node){
  const svg=root.cloneNode(false);
  svg.removeAttribute("style");
  for(const child of root.children)if(child.localName==="defs")svg.append(child.cloneNode(true));
  let branch=node.cloneNode(true);
  for(let p=node.parentNode;p&&p!==root;p=p.parentNode){
    const wrapper=p.cloneNode(false);wrapper.append(branch);branch=wrapper;
  }
  svg.append(branch);
  return svg;
}
function localBox(root,node,view){
  const b=bounds(root,node);
  const pad=Math.max(b.w,b.h)*.018+Math.max(view[2],view[3])*.002;
  return {x:b.x-pad,y:b.y-pad,w:b.w+2*pad,h:b.h+2*pad};
}
// Estimate area from alpha, not from full-canvas PNG rectangles. Missing
// content outside the crop and occlusion inside it use separate denominators.
async function inspect(root,node,view,circle,front,thumb,stack,decoration){
  const box=localBox(root,node,view);
  if(![box.x,box.y,box.w,box.h].every(Number.isFinite)||box.w<=0||box.h<=0)return null;
  const k=340/Math.max(box.w,box.h);
  const u=Math.max(1,Math.round(box.w*k)),v=Math.max(1,Math.round(box.h*k));
  const svg=isolated(root,node);
  svg.setAttribute("viewBox",[box.x,box.y,box.w,box.h].join(" "));
  svg.setAttribute("preserveAspectRatio","none");
  const ctx=await DailyLayout.raster(svg,u,v);
  const pixels=ctx.getImageData(0,0,u,v).data;
  const [x,y,w,h]=view;
  const {width:fw,height:fh}=front.canvas;
  const left=fw*(box.x-x)/w,top=fh*(box.y-y)/h,width=fw*box.w/w,height=fh*box.h/h;
  const totals=stack.map(()=>0);
  let total=0,inside=0,covered=0,l=u,t=v,r=0,b=0;
  for(let j=0;j<v;j++)for(let i=0;i<u;i++){
    const a=pixels[(j*u+i)*4+3];
    if(!a)continue;
    total+=a;l=Math.min(l,i);t=Math.min(t,j);r=Math.max(r,i+1);b=Math.max(b,j+1);
    const px=left+width*(i+.5)/u,py=top+height*(j+.5)/v;
    if(px<0||py<0||px>=fw||py>=fh||circle&&Math.hypot(px/fw-.5,py/fh-.5)>.5)continue;
    const index=Math.floor(py)*fw+Math.floor(px);
    inside+=a;
    let remaining=a;
    for(let z=0;z<stack.length&&remaining>0;z++){
      const portion=remaining*stack[z].alpha[index]/255;
      totals[z]+=portion;remaining-=portion;
    }
    covered+=a-remaining;
  }
  if(!total)return null;
  const blockers=stack.map((f,i)=>({id:f.id,share:inside?totals[i]/inside:0}))
    .filter(b=>b.share>.0001).sort((a,b)=>b.share-a.share);
  if(!decoration){
    front.clearRect(0,0,fw,fh);front.drawImage(ctx.canvas,left,top,width,height);
    const data=front.getImageData(0,0,fw,fh).data,alpha=new Uint8Array(fw*fh);
    for(let i=0;i<alpha.length;i++)alpha[i]=data[4*i+3];
    stack.push({id:node.id,alpha});
  }
  if(thumb){
    const g=thumb.getContext("2d"),k=Math.min(thumb.width/(r-l),thumb.height/(b-t));
    g.imageSmoothingEnabled=root.getAttribute("image-rendering")!=="pixelated";
    g.drawImage(ctx.canvas,l,t,r-l,b-t,(thumb.width-(r-l)*k)/2,(thumb.height-(b-t)*k)/2,(r-l)*k,(b-t)*k);
  }
  const bbox=[box.x+l*box.w/u,box.y+t*box.h/v,(r-l)*box.w/u,(b-t)*box.h/v];
  const cx=bbox[0]+bbox[2]/2,cy=bbox[1]+bbox[3]/2;
  return {bbox,cx,cy,blockers,x:(cx-x)/w,y:(cy-y)/h,inFrame:inside/total,
    obscured:inside?covered/inside:null,visible:(inside-covered)/total};
}
async function inspectAll(root,items,view,circle,active,report){
  const canvas=document.createElement("canvas"),scale=640/Math.max(view[2],view[3]);
  canvas.width=Math.max(1,Math.round(view[2]*scale));canvas.height=Math.max(1,Math.round(view[3]*scale));
  const front=canvas.getContext("2d",{willReadFrequently:true});
  const stack=[],results=[];
  let complete=true;
  for(const item of items){
    if(!active())return;
    let value=null;
    try{value=await inspect(root,root.getElementById(item.id),view,circle,front,item.thumb,stack,item.decoration);}
    catch{complete=false;}
    if(!active())return;
    if(!complete&&value){value.obscured=null;value.visible=null;value.blockers=[];}
    results.push([item,value]);
  }
  // A contact is an authored point in the moving object's local space.
  // It can only test a 2-D support surface, never gravity or scene depth.
  for(const [item,value] of results){
    const n=root.getElementById(item.id),support=n.dataset.support;
    if(value&&support){
      const [x,y,w,h]=view,mask=stack.find(o=>o.id===support);
      const pt=(n.dataset.contact||"").trim().split(/\s+/).map(Number);
      if(pt.length===2&&pt.every(Number.isFinite)){
        const p=new DOMPoint(...pt).matrixTransform(root.getScreenCTM().inverse().multiply(n.getScreenCTM()));
        const a=(p.x-x)/w,b=(p.y-y)/h;
        const index=Math.floor(b*canvas.height)*canvas.width+Math.floor(a*canvas.width);
        const outside=a<0||a>=1||b<0||b>=1||circle&&Math.hypot(a-.5,b-.5)>.5;
        const state=outside?"outside":!mask?"unknown":mask.alpha[index]<128?"off":
          stack.indexOf(mask)<stack.findIndex(o=>o.id===item.id)?"behind":"on";
        value.contact={support,point:[p.x,p.y],state};
      }
    }
    report(item,value);
  }
  if(complete)return {layers:stack,width:canvas.width,height:canvas.height,circle};
}
return {isolated,links,validate,ordered,arrange,family,unlink,bounds,parts,movable,orderable,inspectAll};
})();
