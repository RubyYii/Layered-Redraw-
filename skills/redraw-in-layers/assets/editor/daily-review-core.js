// Pure measurements shared by the standalone comparison and the studio.
const ReviewMath=(()=>{
"use strict";
const finite=Number.isFinite;
const round=(x,p=2)=>Number(x.toFixed(p));
const clamp=x=>Math.min(1,Math.max(0,x));
const full=[0,0,1,1];
function bounds(w,h,rect=full){
  const [x,y,r,b]=rect;
  const l=Math.min(w-1,Math.floor(w*clamp(x))),t=Math.min(h-1,Math.floor(h*clamp(y)));
  return [l,t,Math.max(l+1,Math.ceil(w*clamp(r))),Math.max(t+1,Math.ceil(h*clamp(b)))];
}
function sample(image){
  const {width:w,height:h,data}=image,gray=new Uint8Array(w*h);
  for(let i=0;i<gray.length;i++){
    const k=4*i;gray[i]=Math.round(.2126*data[k]+.7152*data[k+1]+.0722*data[k+2]);
  }
  return {data,gray,w,h};
}
function region(a,b,rect=full,threshold=16){
  if(a.w!==b.w||a.h!==b.h)return null;
  const [x,y,r,v]=bounds(a.w,a.h,rect);
  const n=(r-x)*(v-y);
  let count=0,total=0;
  for(let j=y;j<v;j++)for(let i=x;i<r;i++){
    const k=4*(j*a.w+i);let peak=0;
    for(let c=k;c<k+3;c++)peak=Math.max(peak,Math.abs(a.data[c]-b.data[c]));
    count+=+(peak>=threshold);total+=peak;
  }
  return {threshold,rect,box:[x,y,r,v],total:n,changed:count,rate:100*count/n,meanPeak:total/n};
}
function stats(image,rect=full){
  const {gray,w,h}=image,[x,y,r,v]=bounds(w,h,rect);
  let count=0,ink=0,sum=0,pairs=0,edges=0;
  for(let j=y;j<v;j++)for(let i=x;i<r;i++){
    const p=j*w+i,l=gray[p];count++;sum+=l;ink+=+(l<85);
    if(i>x){pairs++;edges+=+(Math.abs(l-gray[p-1])>=48)}
    if(j>y){pairs++;edges+=+(Math.abs(l-gray[p-w])>=48)}
  }
  return {dark:100*ink/count,edges:pairs?100*edges/pairs:null,gray:sum/count};
}
function overlays(a,b,threshold){
  if(a.w!==b.w||a.h!==b.h)return null;
  const out=new Uint8ClampedArray(a.w*a.h*4);
  for(let i=0;i<a.gray.length;i++){
    const k=4*i;
    let peak=0;
    for(let c=k;c<k+3;c++)peak=Math.max(peak,Math.abs(a.data[c]-b.data[c]));
    const gray=146+Math.round(b.gray[i]*.42);
    out[k]=peak>=threshold?230:gray;out[k+1]=peak>=threshold?79:gray;out[k+2]=peak>=threshold?36:gray;out[k+3]=255;
  }
  return out;
}
function judge(a,b,limits={}){
  if(!finite(a)||!finite(b))return {state:"未测",delta:null,relative:null};
  const {min,max}=limits;
  if(finite(min)&&finite(max)&&min>max)throw Error("下限不能大于上限");
  const delta=b-a,result={delta,relative:a>0?100*delta/a:null,state:"观察"};
  if(!finite(min)&&!finite(max))return result;
  const dist=x=>Math.max(0,finite(min)?min-x:0,finite(max)?x-max:0);
  const from=dist(a),to=dist(b);
  return {...result,from,to,progress:from-to,state:from===0&&to===0?"均达标":to===0?"达标":to<from?"接近":to>from?"偏离":"未达标"};
}
function layers(A,B){
  const ob=m=>new Map(m.objects.filter(o=>!o.decoration).map(o=>[o.id,o]));
  const a=ob(A),b=ob(B),res=[];
  for(const id of new Set([...a.keys(),...b.keys()])){
    const o=a.get(id),p=b.get(id),name=(p||o).name||id;
    const desc=(o,m)=>{
      const x=o?.measurement;
      if(!x)return {};
      const pose=o.effectivePose||{};
      return {x:x.x*100,y:x.y*100,width:x.bbox[2]/m.viewBox[2]*100,height:x.bbox[3]/m.viewBox[3]*100,
        inFrame:x.inFrame*100,occluded:finite(x.obscured)?x.obscured*100:null,visible:finite(x.visible)?x.visible*100:null,
        stretch:pose.stretchRatio,angle:pose.angleDeg,contact:x.contact?.state,rank:o.frontRank,twist:o.matter?.twist||0,
        bulge:o.matter?.bulge||0,melt:o.matter?.melt||0,kind:o.matter?.kind||"original"};
    };
    const left=desc(o,A),right=desc(p,B);
    const changed=Object.keys(left).some(k=>finite(left[k])&&finite(right[k])?Math.abs(left[k]-right[k])>.005:left[k]!==right[k]);
    const status=!o?"仅 B":!p?"仅 A":!o.measurement||!p.measurement?"未测":changed?"有变化":"";
    res.push({id,name,left,right,status,locked:(p||o).locked});
  }
  return res.sort((a,b)=>Number(a.locked)-Number(b.locked)||Number(!!b.status)-Number(!!a.status));
}
function tally(records,kind){
  const all=records.filter(r=>r.kind===kind);
  if(kind==="pair"){
    const votes=key=>all.filter(t=>t.choice===key).length;
    return {a:votes("a"),b:votes("b"),tie:votes("tie"),neither:votes("neither"),n:all.length};
  }
  const rate=k=>{
    const v=all.filter(t=>t.side===k),yes=v.filter(t=>t.choice==="yes").length;
    return {n:v.length,yes,rate:v.length?100*yes/v.length:null};
  };
  const a=rate("a"),b=rate("b");
  return {a,b,delta:a.n&&b.n?b.rate-a.rate:null,n:all.length};
}
// Integral of twice the local luminance variation. Each pair contributes its
// absolute difference to both endpoints, so a boundary pair gets half weight.
// The white-backed input is capped at 1024², well within Uint32 range.
const cutoffs=[32,48,64];
function profile({w,h,gray}){
  const n=w*h,stride=w+1,grid=new Uint32Array(stride*(h+1));
  const counts=[0,0,0],pairs=2*n-w-h;
  const edge=(a,b)=>{
    const d=Math.abs(gray[a]-gray[b]);
    if(d>=32){counts[0]++;if(d>=48){counts[1]++;if(d>=64)counts[2]++}}
    return d;
  };
  for(let y=0;y<h;y++){
    let sum=0;
    for(let x=0;x<w;x++){
      const i=y*w+x,k=(y+1)*stride+x+1;
      if(x)sum+=edge(i,i-1);
      if(y)sum+=edge(i,i-w);
      if(x+1<w)sum+=Math.abs(gray[i]-gray[i+1]);
      if(y+1<h)sum+=Math.abs(gray[i]-gray[i+w]);
      grid[k]=grid[k-stride]+sum;
    }
  }
  const total=grid[grid.length-1];
  function measure(rect){
    const [x,y,r,v]=bounds(w,h,rect),area=100*(r-x)*(v-y)/n;
    const value=grid[v*stride+r]+grid[y*stride+x]-grid[y*stride+r]-grid[v*stride+x];
    const share=total?100*value/total:null;
    return {area,share,energy:value/2,concentration:finite(share)?share/area:null};
  }
  return {w,h,measure,edges:counts.map(v=>pairs?100*v/pairs:null)};
}
function compareProfiles(a,b,zones){
  if(a.w!==b.w||a.h!==b.h)return null;
  const edges=cutoffs.map((t,i)=>({threshold:t,a:a.edges[i],b:b.edges[i],...judge(a.edges[i],b.edges[i])}));
  const regions=zones.slice(1).map(z=>{
    const x=a.measure(z.rect),y=b.measure(z.rect);
    return {id:z.id,name:z.name,area:x.area,a:x.share,b:y.share,energyA:x.energy,energyB:y.energy,
      densityA:x.concentration,densityB:y.concentration,...judge(x.share,y.share)};
  });
  return {width:a.w,height:a.h,edges,regions};
}
function direction(values){
  const v=values.filter(finite);
  const pos=v.filter(x=>x>1e-10).length,neg=v.filter(x=>x< -1e-10).length;
  return {n:v.length,pos,neg,flat:v.length-pos-neg,reversed:!!(pos&&neg)};
}
function ratings(records){
  const valid=records.filter(r=>r.kind==="simplicity"&&[r.a,r.b].every(x=>Number.isInteger(x)&&x>=1&&x<=7));
  const mean=k=>valid.length?valid.reduce((sum,r)=>sum+r[k],0)/valid.length:null;
  const a=mean("a"),b=mean("b");
  return {n:valid.length,a,b,delta:valid.length?b-a:null,distribution:["a","b"].map(k=>
    Array.from({length:7},(_,i)=>valid.filter(r=>r[k]===i+1).length))};
}
// Same image-space rectangle for both versions, clipped to their common
// frame. These are bounding boxes of rendered layers, not object masks.
function layerFrame(layer){
  if(!layer)return null;
  const boxes=[];
  for(const p of [layer.left,layer.right]){
    if(!p||![p.x,p.y,p.width,p.height].every(finite)||p.width<=0||p.height<=0)return null;
    const rect=[p.x-p.width/2,p.y-p.height/2,p.x+p.width/2,p.y+p.height/2].map(x=>clamp(x/100));
    if(rect[2]<=rect[0]||rect[3]<=rect[1])return null;
    boxes.push(rect);
  }
  const rect=boxes[0].map((v,i)=>i<2?Math.min(v,boxes[1][i]):Math.max(v,boxes[1][i]));
  return rect.every((v,i)=>v===full[i])?null:rect;
}
return {full,round,bounds,sample,region,stats,overlays,judge,layers,tally,profile,compareProfiles,direction,ratings,layerFrame};
})();
