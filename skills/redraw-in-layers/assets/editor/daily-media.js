// Media change how forms are drawn. Time-of-day grading stays independent.
const DailyMedia=(()=>{
"use strict";
const catalog={
  original:["原画","保留原来的笔触和配色。"],
  sketch:["钢笔淡彩","断线勾杯沿，色块略微错开。海面留出大片纸白。"],
  wood:["套色木刻","用深蓝整块铺底。反白的刀痕顺着杯壁和水面走。"],
  stained:["彩绘玻璃","用铅条把太阳、海浪和果肉分成独立的透光色片。"],
  wash:["淡彩描边","提取明暗交界处的线条，压淡色面，让亮部接近纸白。"],
  print:["双色刻印","将明暗归为几档，让横向刻纹穿过中间调。"],
  offset:["错版套印","暖红与蓝绿墨版略微错位，沿物体边缘留下套印痕迹。"]
};
const choices=editions=>editions?["original","sketch","wood","stained"]:["original","wash","print","offset"];
const name=key=>catalog[key][0];
const note=(key,coast)=>coast?(key==="original"?"平涂和渐变带出海报感。留意水面的闪光和茶汤的透明度。":catalog[key][1]):({
  sketch:"看线条的轻重、断开的位置，以及哪些地方露出了纸白。",
  wood:"看深浅两大块怎样分开，留意刻痕如何沿着物体转向。",
  stained:"看轮廓和分隔线怎样围出透光的色片。"
}[key]||catalog[key][1]);
// Recognize the actual plate, including saved drafts with extra stickers.
// Never replace a user's drawing on the strength of a layer name alone.
function matches(source,plate){
  if(source.getAttribute("viewBox")!==plate.getAttribute("viewBox"))return false;
  const parts=[...source.children].filter(n=>!n.matches("image[data-attachment]"));
  return parts.length===plate.children.length&&parts.every((n,i)=>n.isEqualNode(plate.children[i]));
}
function preserved(base,d){
  const keep=new Set();
  for(const id of Object.keys(d.edits)){
    const part=base.getElementById(id),owner=part?.closest("g[data-layer]");
    if(owner&&owner!==part)keep.add(owner.id);
  }
  return keep;
}
const ns="http://www.w3.org/2000/svg";
function add(parent,tag,attrs={}){
  const node=document.createElementNS(ns,tag);
  for(const [k,v] of Object.entries(attrs))node.setAttribute(k,v);
  parent.append(node);
  return node;
}
// Universal treatments operate on the painted composite. Preserve the alpha
// of the original artwork and exclude captions added in the studio.
function process(root,key){
  const layers=[...root.children].filter(n=>n.matches("g,path,rect,circle,line,ellipse,polygon,polyline,text,image,use")&&!n.id.startsWith("note-"));
  if(!layers.length)return;
  let id="lr-medium";
  while(root.getElementById(id))id+="-x";
  const f=add(add(root,"defs"),"filter",{id,"color-interpolation-filters":"sRGB",x:"-4%",y:"-4%",width:"108%",height:"108%"});
  const matrix=(source,rows,result)=>add(f,"feColorMatrix",{in:source,type:"matrix",values:rows.join(" ")+" 0 0 0 0 1",result});
  const mix=(a,b,x,y,bias,result)=>add(f,"feComposite",{in:a,in2:b,operator:"arithmetic",k2:x,k3:y,k4:bias,result});
  const rgb=(source,inks,result)=>{
    const step=add(f,"feComponentTransfer",{in:source,result});
    [..."RGB"].forEach((c,i)=>add(step,"feFunc"+c,{type:"discrete",tableValues:inks.map(v=>((v>>(16-8*i))&255)/255).join(" ")}));
  };
  const w=Math.max(.15,Math.min(14,root.viewBox.baseVal.width/700));
  const luma=".24 .66 .1 0 0";
  matrix("SourceGraphic",[luma,luma,luma],"tone");
  if(key==="wash"){
    add(f,"feGaussianBlur",{in:"tone",stdDeviation:w*1.2,result:"soft"});
    mix("soft","tone",4,-4,0,"edge");
    matrix("SourceGraphic",[".58 .06 .02 0 .36",".03 .61 .02 0 .34",".02 .06 .56 0 .31"],"wash");
    mix("wash","edge",1,-.94,0,"paper");
  }else if(key==="print"){
    add(f,"feTurbulence",{type:"fractalNoise",baseFrequency:(.025/w)+" "+(.44/w),numOctaves:2,seed:15,result:"grooves"});
    matrix("grooves",[luma,luma,luma],"cuts");
    mix("tone","cuts",1,.34,-.228,"carved");
    rgb("carved",[0x10253a,0x122639,0x193649,0x21536b,0x487083,0xb24729,0xd55f30,0xf49f52,0xffdfa2,0xfff2cf],"press");
    mix("press","SourceGraphic",.83,.17,0,"paper");
  }else{
    const ink=(source,shift,inks,result)=>{
      add(f,"feOffset",{in:source,dx:shift*w,dy:-shift*w*.54,result:"plate"});
      rgb("plate",inks,result);
    };
    ink("tone",-1.9,[0x124964,0x175f7a,0x27889c,0x73b6ba,0xa0c8c2,0xcde9d3,0xfffcdb],"cyan");
    matrix("SourceGraphic",[".83 .13 .04 0 0",".83 .13 .04 0 0",".83 .13 .04 0 0"],"red");
    ink("red",1.9,[0xbc284b,0xd33c55,0xeb5a64,0xff7470,0xff9c79,0xffcab0,0xfff4df],"warm");
    add(f,"feBlend",{in:"cyan",in2:"warm",mode:"multiply",result:"register"});
    mix("register","SourceGraphic",.84,.16,0,"paper");
  }
  matrix("paper",["1 0 0 0 0","0 1 0 0 0","0 0 1 0 0"],"opaque");
  add(f,"feComposite",{in:"opaque",in2:"SourceGraphic",operator:"in"});
  let wrapper;
  for(const node of layers){
    if(!wrapper||wrapper.nextElementSibling!==node){
      wrapper=add(root,"g",{filter:"url(#"+id+")"});
      root.insertBefore(wrapper,node);
    }
    wrapper.append(node);
  }
}
// An SVG can supply three complete sets of drawings in root-level defs.
// A set may cover just the main subjects, but the targets must match in
// every edition. Unlisted layers always keep their original geometry.
function embedded(root){
  const sets=new Map();
  let targets;
  for(const node of root.children){
    if(!node.matches("defs[data-daily-medium]"))continue;
    const key=node.dataset.dailyMedium;
    if(!choices(true).slice(1).includes(key)||sets.has(key))throw Error("画风图层名称未知或重复。");
    const ids=new Set();
    for(const part of node.children){
      if(!part.hasAttribute("data-for"))continue;
      const id=part.dataset.for,layer=root.getElementById(id);
      if(part.localName!=="g"||ids.has(id)||layer?.parentNode!==root||!layer.matches("g[data-layer=true]"))
        throw Error("每种画风只能为同一个顶层物件指定一幅画。");
      ids.add(id);
    }
    if(!ids.size||targets&&(ids.size!==targets.size||[...ids].some(id=>!targets.has(id))))
      throw Error("三种画风需要对应同一批物件。");
    targets=ids;
    sets.set(key,node);
  }
  if(!sets.size)return null;
  if(sets.size!==3)throw Error("画稿缺少配套的速写、木刻或彩窗图层。");
  return {edition:key=>sets.get(key)};
}
function redraw(root,edition,keep){
  const defs=edition.cloneNode(true);
  defs.removeAttribute("data-daily-medium");
  for(const part of [...defs.children]){
    if(!part.hasAttribute("data-for"))continue;
    const id=part.dataset.for;
    part.remove();
    if(keep.has(id))continue;
    const node=root.getElementById(id);
    part.removeAttribute("data-for");
    node.replaceChildren(part);
    node.dataset.edition="true";
  }
  if(defs.childElementCount)root.prepend(defs);
}
function finish(root,base,d,editions){
  if(editions)for(const n of [...root.children])if(n.matches("defs[data-daily-medium]"))n.remove();
  if(!d.medium||d.medium==="original")return;
  if(editions)redraw(root,editions.edition(d.medium),preserved(base,d));
  else process(root,d.medium);
}
// A monochrome diagnostic, never a beauty score. Count left/up neighbor
// pairs only once, ignoring empty pixels and the outside of a round crop.
function measure(img,circle){
  const w=img.naturalWidth,h=img.naturalHeight,ratio=320/Math.max(w,h);
  const canvas=document.createElement("canvas");
  const a=canvas.width=Math.max(1,Math.round(w*ratio)),b=canvas.height=Math.max(1,Math.round(h*ratio));
  const ctx=canvas.getContext("2d",{willReadFrequently:true});
  ctx.drawImage(img,0,0,a,b);
  const rgba=ctx.getImageData(0,0,a,b).data,gray=new Int16Array(a*b).fill(-1);
  let count=0,dark=0,pairs=0,edges=0;
  for(let y=0;y<b;y++)for(let x=0;x<a;x++){
    const index=y*a+x,k=4*index;
    if(rgba[k+3]<128||circle&&((x+.5)/a-.5)**2+((y+.5)/b-.5)**2>.25)continue;
    const v=gray[index]=Math.round(.2126*rgba[k]+.7152*rgba[k+1]+.0722*rgba[k+2]);
    count++;if(v<85)dark++;
    if(x&&gray[index-1]>=0){pairs++;if(Math.abs(gray[index-1]-v)>=48)edges++;}
    if(y&&gray[index-a]>=0){pairs++;if(Math.abs(gray[index-a]-v)>=48)edges++;}
  }
  return count&&pairs?{dark:100*dark/count,edges:100*edges/pairs}:null;
}
return {choices,name,note,matches,embedded,preserved,finish,measure};
})();
