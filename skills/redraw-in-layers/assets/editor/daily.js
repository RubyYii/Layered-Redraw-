// The source stays immutable. A draft stores small, reversible changes keyed by stable SVG IDs.
(() => {
"use strict";
const $ = id => document.getElementById(id);
const art = $("art").attachShadow({mode:"open"});
const NS = "http://www.w3.org/2000/svg";
const linked = /^https?:$/.test(location.protocol);
const esc = text => new TextEncoder().encode(text);
const clamp = (v,min,max) => Math.max(min,Math.min(max,v));
const round = n => Number(n.toFixed(5));
const json = JSON.stringify;
const clone = data => structuredClone(data);
const format = "layered-redraw-daily-v1";
const dyes = [["柿子红","#cf4c32"],["姜黄","#e59c21"],["松石绿","#228477"],["靛青","#365588"],["丁香紫","#905894"],["米白","#fff4db"],["墨色","#273b36"]];
const palettes = new Map(dyes.map(([name,color])=>[color,name]));
const sizes = {source:"原比例",avatar:"1∶1 圆形",card:"3∶4",cover:"16∶9"};
const number = (n,min,max) => typeof n === "number" && Number.isFinite(n) && n>=min && n<=max;
const colorRE = /^#[\da-f]{6}$/i;
const sourceFrame = () => ({kind:"source",x:.5,y:.5,zoom:100});
const blank = () => ({edits:{},labels:[],frame:sourceFrame()});
const empty = blank();
const fields = ["dx","dy","angle","scale","widthPct","lean","flip","carry","px","py","fill","stroke","display","text"];
const vectorTags = "path,rect,ellipse,circle,line,polygon,polyline,text,tspan,image,use";
const forbidden = "script,foreignObject,iframe,object,embed,style,animate,animateMotion,animateTransform,set,discard,a,feImage";
const maxSource = 28*1024*1024;
let src, base, frameBox, layers, scenes, current, selected, session, fileName, sourceHash;
let draft=blank(), kept=[], past=[], future=[], viewing=false, panning=false, moving=null, pending=null;
let timer, recordTimer, locked=false, showBounds=false, cachedKey, urls=[], hydrating=false;
let editions=null,surfaces;
let isCat, cardBox, book="", pixelArt=false, exporting=false, bitmaps=new Map();
const sampler=document.createElement("canvas");
sampler.width=sampler.height=1;
const hit=sampler.getContext("2d",{willReadFrequently:true});

function message(text) {
  $("info").textContent=text;
  $("info").hidden=false;
  clearTimeout(timer);
  timer=setTimeout(()=>$("info").hidden=true,4200);
}
function safe(fn) {
  return async (...args)=>{
    try {await fn(...args);}
    catch(e){message(e.message||String(e));}
  };
}
function el(tag,text) {
  const n=document.createElement(tag);
  if(text!==undefined)n.textContent=text;
  return n;
}
function shape(tag,attrs) {
  const n=document.createElementNS(NS,tag);
  for(const [k,v] of Object.entries(attrs))n.setAttribute(k,String(v));
  return n;
}
function object(root,id){return root.getElementById(id);}
function label(node){return node?.dataset.labelZh||node?.dataset.label||node?.id||"";}
function isLocked(node) {
  return !node||!!node.closest('[data-locked="true"]')||!!node.querySelector('[data-locked="true"]');
}
function check(ok,text="画稿不完整，已保留当前作品。") {
  if(!ok)throw new Error(text);
}
function same(a,b) {return json(a)===json(b);}
function openSVG(text) {
  check(typeof text==="string" && text.length<=maxSource,"请使用小于 28 MB 的 SVG。");
  check(!/<!DOCTYPE|<!ENTITY/i.test(text),"请另存为不带 DTD 的普通 SVG。");
  const doc=new DOMParser().parseFromString(text,"image/svg+xml");
  const root=doc.documentElement;
  check(root.localName==="svg" && root.namespaceURI===NS && !doc.querySelector("parsererror"),"无法读取这张 SVG。");
  check(!root.querySelector(forbidden),"这个 SVG 含有交互元素或独立样式表，请导出为使用内联属性的静态 SVG。");
  let next=1;
  const used=new Set();
  for(const node of [root,...root.querySelectorAll("*")]) {
    check(node.namespaceURI===NS,"请先导出为普通 SVG。");
    for(const a of [...node.attributes]){
      const k=a.localName.toLowerCase(),v=a.value.trim();
      check(!k.startsWith("on") && !["src","base"].includes(k) && !/javascript:|@import|url\(\s*['"]?(?!#)['"]?[^#'"\s]/i.test(v),"不能载入包含脚本或外部链接的 SVG。");
      if(k==="href")check(v.startsWith("#")||node.localName==="image"&&/^data:image\/(png|jpe?g|webp);base64,[a-z0-9+/=\s]+$/i.test(v),"照片须嵌入 SVG，不能引用外部文件。");
      if(k==="style")check(!/[\\@]|expression\s*\(|behavior\s*:/i.test(v),"请展开 SVG 样式后重试。");
    }
    if(node.id){
      check(!used.has(node.id)&&!(node.id in Object.prototype)&&node.id.length<256,"图形 ID 重复或无效。");
      used.add(node.id);
    }
  }
  const vb=root.viewBox.baseVal;
  if(vb.width<=0||vb.height<=0){
    const w=parseFloat(root.getAttribute("width")),h=parseFloat(root.getAttribute("height"));
    check(w>0&&h>0&&Number.isFinite(w+h),"无法确定 SVG 的宽高。");
    root.setAttribute("viewBox","0 0 "+w+" "+h);
  }
  const box=root.viewBox.baseVal;
  check(number(box.width,.001,1e6)&&number(box.height,.001,1e6),"画布尺寸不受支持。");
  for(const node of root.querySelectorAll("g,"+vectorTags)) {
    if(!node.id){
      while(used.has("draw-part-"+next))next++;
      node.id="draw-part-"+next++;
      node.dataset.dailyId="auto";
    }
  }
  root.setAttribute("preserveAspectRatio","xMidYMid meet");
  return document.importNode(root,true);
}
const serial = root => new XMLSerializer().serializeToString(root);
function validateDraft(d,root,collection) {
  check(d && d.edits && typeof d.edits==="object" && !Array.isArray(d.edits) && Array.isArray(d.labels) && d.labels.length<=80);
  check(DailyArt.isValid(d));
  check(d.medium===undefined||DailyMedia.choices(collection).includes(d.medium),"这张作品不支持画稿中的画风。");
  DailySpace.validate(root,d);
  DailyCompose.validate(root,d);
  check(DailyMatter.valid(root,d),"物件的材质或扭曲参数无效，已保留当前作品。");
  if(d.hero!==undefined)check(typeof d.hero==="string"&&(!d.hero||object(root,d.hero)?.parentNode===root),"主角图层不存在。");
  check(d.frame && Object.hasOwn(sizes,d.frame.kind) && number(d.frame.x,0,1) && number(d.frame.y,0,1) && number(d.frame.zoom,100,400));
  const keys=new Set();
  for(const item of d.labels) {
    check(item && /^note-[a-z0-9-]+$/.test(item.id) && !keys.has(item.id) && !object(root,item.id));
    check(number(item.x,-1e7,1e7)&&number(item.y,-1e7,1e7)&&number(item.size,.00001,1e6));
    keys.add(item.id);
  }
  for(const [key,v] of Object.entries(d.edits)) {
    const node=object(root,key);
    check((keys.has(key)||node && node.matches("g,"+vectorTags)&&!isLocked(node)&&!node.closest("defs"))&&v&&typeof v==="object");
    for(const [k,n] of Object.entries(v)){
      check(fields.includes(k));
      if(["widthPct","lean","flip","carry"].includes(k))check(node&&node.parentNode===root);
      if(k==="carry")check(DailyCompose.validCarry(n),"联动物件的变换无效。");
      else if(k==="text")check(typeof n==="string"&&n.length<=500&&(keys.has(key)||(node.matches("text,tspan")&&!node.childElementCount)));
      else if(k==="fill"||k==="stroke")check(colorRE.test(n));
      else if(k==="display")check(n==="inline"||n==="none");
      else check(number(n,-1e7,1e7));
    }
    if(v.scale!==undefined)check(number(v.scale,10,300));
    if(v.angle!==undefined)check(number(v.angle,-180,180));
    if(v.flip!==undefined)check(v.flip===0||v.flip===1);
    if(v.widthPct!==undefined)check(number(v.widthPct,55,160));
    if(v.lean!==undefined)check(number(v.lean,-32,32));
    check((v.px===undefined)===(v.py===undefined));
  }
}
function freshUrl(blob) {
  const url=URL.createObjectURL(blob);
  urls.push(url);
  return url;
}
function svgBlob(root) {return new Blob([serial(root)],{type:"image/svg+xml;charset=utf-8"});}
// The version strip and look samples share one small bitmap per source layer.
// The canvas, comparisons, saved files and exports always use the originals.
const reduced=new WeakMap();
function thumbnail(root){
  for(const node of root.querySelectorAll("image")){
    const image=bitmaps.get(node.id);
    if(!image||Math.max(image.width,image.height)<=384)continue;
    if(!reduced.has(image)){
      const canvas=document.createElement("canvas"),k=384/Math.max(image.width,image.height);
      canvas.width=Math.max(1,Math.round(image.width*k));canvas.height=Math.max(1,Math.round(image.height*k));
      const ctx=canvas.getContext("2d");
      ctx.imageSmoothingEnabled=!pixelArt;
      ctx.imageSmoothingQuality="high";
      ctx.drawImage(image,0,0,canvas.width,canvas.height);
      reduced.set(image,canvas.toDataURL("image/png"));
    }
    node.removeAttributeNS("http://www.w3.org/1999/xlink","href");
    node.setAttribute("href",reduced.get(image));
  }
  const box=root.viewBox.baseVal,k=Math.min(320/box.width,240/box.height);
  root.setAttribute("width",Math.max(1,Math.round(box.width*k)));
  root.setAttribute("height",Math.max(1,Math.round(box.height*k)));
  return svgBlob(root);
}
function download(blob,suffix,name=fileName){
  const link=el("a");
  link.href=URL.createObjectURL(blob);
  link.download=name.replace(/[<>:"/\\|?*\x00-\x1f]/g,"_").slice(0,90)+suffix;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(()=>URL.revokeObjectURL(link.href),20000);
}
async function digest(text) {
  const bytes=await crypto.subtle.digest("SHA-256",esc(text));
  return Array.from(new Uint8Array(bytes),x=>x.toString(16).padStart(2,"0")).join("");
}
function remember() {
  if(!sourceHash||hydrating)return;
  clearTimeout(recordTimer);
  const key=cachedKey;
  try {
    localStorage.setItem(key,json({draft,kept}));
    $("status").textContent=base.querySelector("[data-attachment]")?"请下载画稿保留贴图":"调整已存本机";
  } catch {
    $("status").textContent="请下载画稿保存";
  }
}
function schedule(){
  $("status").textContent="正在保存…";
  clearTimeout(recordTimer);
  recordTimer=setTimeout(remember,350);
}
function journal(before) {
  if(!before||same(before,draft))return;
  past.push(before);
  if(past.length>70)past.shift();
  future=[];
  schedule();
}
function finish(){
  if(pending){journal(pending);pending=null;syncActions();}
}
function change(fn,live=false) {
  if(!base||viewing||locked)return;
  if(!live)finish();
  const before=live?(pending||=clone(draft)):clone(draft);
  fn();
  if(!live)journal(before);
  refresh();
}
function edits(d,id){return d.edits[id]||(d.edits[id]={});}
function undo(again){
  if(locked||viewing)return;
  finish();
  const [from,to]=again?[future,past]:[past,future];
  if(!from.length)return;
  to.push(draft);draft=from.pop();schedule();refresh();
}
function translateAttrs(id,v) {
  const attrs={};
  for(const name of ["fill","stroke","display"])if(v[name]!==undefined)attrs[name]=v[name];
  if(v.dx||v.dy||v.carry||DailyCompose.hasPose(v)) {
    const m=DailyCompose.matrix(object(base,id),v);
    attrs.transform="matrix("+[m.a,m.b,m.c,m.d,m.e,m.f].map(round).join(" ")+")";
  }
  return attrs;
}
function bounds(d) {
  return d.frame.kind==="card"&&cardBox?cardBox:frameBox;
}
function frame(d) {
  const {kind,x,y,zoom}=d.frame;
  const [x0,y0,w,h]=bounds(d);
  const ratio={source:w/h,avatar:1,card:.75,cover:16/9}[kind];
  const width=Math.min(w,h*ratio)*100/zoom,height=width/ratio;
  return [x0+clamp(w*x-width/2,0,Math.max(0,w-width)),y0+clamp(h*y-height/2,0,Math.max(0,h-height)),width,height];
}
// Optional portrait offsets are view-only. Never commit them to the source project.
function cardMatrix(node) {
  const values=node?.dataset.cardMatrix?.trim().split(/ +/).map(Number);
  return values?.length===6&&values.every(n=>number(n,-1e6,1e6))?new DOMMatrix(values):null;
}
function applyEdit(node,id,v,card) {
  const original=object(base,id);
  const attrs=translateAttrs(id,v);
  const layout=card&&cardMatrix(original);
  if(layout)attrs.transform=layout.toString()+" "+(attrs.transform||original.getAttribute("transform")||"");
  for(const key of ["fill","stroke","transform","display"]){
    const value=attrs[key]??original?.getAttribute(key);
    if(value==null)node.removeAttribute(key);
    else node.setAttribute(key,value);
  }
  if(node.matches("text,tspan")&&!node.childElementCount)node.textContent=v.text??original?.textContent??"";
}
function renderCopy(d,preview=false,quick=null){
  const root=base.cloneNode(true);
  const family={serif:"STSong, Songti SC, SimSun, serif",kai:"Kaiti SC, KaiTi, STKaiti, serif",sans:"Microsoft YaHei, sans-serif"};
  for(const note of d.labels){
    const print=d.typeface&&d.typeface!=="sans";
    root.append(shape("text",{id:note.id,x:note.x,y:note.y,"font-size":note.size,"font-family":family[d.typeface||"sans"],
      "font-weight":print?"normal":"bold","text-anchor":"middle","paint-order":"stroke","stroke":"#152934",
      "stroke-opacity":print?".23":".42","stroke-width":note.size*(print?.027:.065),"letter-spacing":print?"0.08em":"normal","data-label-zh":"文字"}));
  }
  const card=d.frame.kind==="card"&&!!cardBox;
  if(card)for(const image of root.querySelectorAll('image[data-attachment="backdrop"]')){
    ["x","y","width","height"].forEach((k,i)=>image.setAttribute(k,cardBox[i]));
  }
  if(card)for(const layer of layers){
    if(cardMatrix(layer)&&!d.edits[layer.id])applyEdit(object(root,layer.id),layer.id,{},true);
  }
  for(const [id,v] of Object.entries(d.edits))applyEdit(object(root,id),id,v,card);
  DailySpace.arrange(root,d);
  DailyArt.finish(root,d,book,()=>{
    DailyMedia.finish(root,base,d,editions);
    if(d.matter)surfaces.apply(root,d,quick,coastal);
  });
  const box=frame(d);
  root.setAttribute("viewBox",box.join(" "));
  root.setAttribute("width",preview?"100%":Math.max(1,Math.round(box[2])));
  root.setAttribute("height",preview?"100%":Math.max(1,Math.round(box[3])));
  return root;
}


function displayDraft(){return viewing?empty:draft;}
function active(){return current&&object(current,selected);}
function choose(id,outline=true) {
  finish();selected=id;showBounds=outline;panning=false;sync();
}
function frameSize(d) {
  const [, ,w,h]=frame(d);
  const resolution=Number($("res").value);
  const factor=d.frame.kind==="source"?resolution:resolution*({avatar:1024,card:1440,cover:1920}[d.frame.kind])/Math.max(w,h);
  return [Math.max(1,Math.round(w*factor)),Math.max(1,Math.round(h*factor))];
}
function fit(){
  if(!current)return;
  const [w,h]=frame(displayDraft()).slice(2),stage=$("stage"),paper=$("paper");
  const margin=stage.clientWidth<600?26:36;
  const ratio=Math.min((stage.clientWidth-margin)/w,(stage.clientHeight-24)/h);
  paper.style.width=w*ratio+"px";paper.style.height=h*ratio+"px";
  paper.classList.toggle("round",displayDraft().frame.kind==="avatar");
  outline();
}
function outline(){
  drawGuide();
  const node=active(),mark=$("outline");
  mark.hidden=true;
  if(!showBounds||viewing||panning||!node||moving)return;
  let a=node.getBoundingClientRect();
  const p=$("paper").getBoundingClientRect();
  if(node.matches("g[data-layer][data-bbox]")&&node.firstElementChild?.matches("image")){
    const b=DailySpace.bounds(current,node),[x,y,w,h]=frame(displayDraft());
    a={left:p.left+(b.x-x)*p.width/w,top:p.top+(b.y-y)*p.height/h,width:b.w*p.width/w,height:b.h*p.height/h};
  }
  if(a.width+a.height===0)return;
  Object.assign(mark.style,{left:a.left-p.left-3+"px",top:a.top-p.top-3+"px",width:a.width+6+"px",height:a.height+6+"px"});
  mark.hidden=false;
}
function paintKey(node){
  if(book==="paper"&&node?.id==="scarf")return "fill";
  if(!node||node.matches("image,use")||node.querySelector("image"))return null;
  if(node.matches("g")&&!node.hasAttribute("fill")&&!node.hasAttribute("stroke"))return null;
  if(node.style.fill||node.style.stroke)return null;
  return node.matches("line,polyline")||getComputedStyle(node).fill==="none"?"stroke":"fill";
}
function swatchColor(node,key){
  const canvas=hit;
  canvas.fillStyle="#000000";
  canvas.fillStyle=getComputedStyle(node)[key];
  return canvas.fillStyle;
}
function visibleNode(node){return node&&!node.closest('[display="none"]')&&!isLocked(node);}
function targetChoices(){
  const select=$("target");
  const choices=[];
  for(const note of draft.labels)choices.push([note.id,"文字 · "+(draft.edits[note.id]?.text||"空白").slice(0,15)]);
  for(const layer of [...layers].reverse()){
    const node=object(current,layer.id);
    if(!visibleNode(node))continue;
    choices.push([layer.id,label(layer)]);
    for(const part of node.querySelectorAll("g[data-label-zh],text[id],tspan[id]")){
      if(visibleNode(part))choices.push([part.id,"　"+(part.dataset.labelZh||part.textContent.slice(0,15)||part.id)]);
    }
  }
  if(!visibleNode(active()))selected=choices[0]?.[0]||"";
  if(active()&&!choices.some(([id])=>id===selected))choices.unshift([selected,label(active())]);
  select.replaceChildren(...choices.map(([id,text])=>new Option(text,id)));
  select.value=selected;
  select.disabled=!choices.length;
}
function syncActions(){
  $("undo").disabled=viewing||!past.length&&!pending;
  $("redo").disabled=viewing||!future.length||!!pending;
  $("keep").disabled=viewing||same(draft,empty)||kept.some(d=>same(d,draft));
  $("compare").setAttribute("aria-pressed",String(viewing));
  $("compare").textContent=viewing?"回到试画":"看原作";
  $("move").setAttribute("aria-pressed",String(!panning));
  $("pan").setAttribute("aria-pressed",String(panning));
  $("original").hidden=!viewing;
  $("move").disabled=$("pan").disabled=$("svgOut").disabled=viewing;
  $("export").disabled=viewing||exporting;
  $("apply").hidden=!session?.can_write;
  $("apply").textContent="写回工程";
  const editable=Object.keys(draft.edits).filter(id=>object(base,id));
  const hasAutoId=editable.some(id=>object(base,id).dataset.dailyId==="auto");
  $("apply").disabled=viewing||!editable.length||hasAutoId;
  $("previous").hidden=!session?.previous;
  $("previous").disabled=viewing;
  $("scope").textContent=session?.can_write
    ?(hasAutoId?"未命名的对象仅存入副本。":"写回保留图层和历史。材质、局部形变、画风、光色、取景、新文字、顺序和跟随请用「保存画稿」保留。")
    :session?"保留原始图层。此处的调整只存入画稿和导出图。":"原文件不变。保存画稿后，可在其他设备上继续编辑。";
  $("project").hidden=!linked||!!session;
  $("advanced").hidden=!linked;
  $("help").textContent=viewing?"对照中 · 原作未改变":panning?"拖动取景，在细调中调节倍率":book&&selected?.endsWith("-pet")&&draft.trail!==false?"拖动小满，脚印会跟着走":active()?.matches("image")?"照片按整张移动，可添加独立文字":"点选或拖动对象，方向键可微调";
  if(composing&&!viewing)$("help").textContent="点选物件，拖动换位。角度为平面旋转。";
  if(spatial&&!viewing)$("help").textContent="点选物件，拖动或用方向键微调";
  $("dimensions").textContent=frameSize(displayDraft()).join(" × ")+" px";
  for(const btn of $("versions").children)btn.setAttribute("aria-pressed",String(btn.dataset.index==="original"?viewing||same(draft,empty):!viewing&&same(draft,kept[Number(btn.dataset.index)])));
}
function sync(){
  if(!current)return;
  if(!viewing)targetChoices();
  const d=displayDraft(),node=active(),v=d.edits[selected]||{};
  const paint=paintKey(node);
  $("pose").hidden=!node;
  $("paint").hidden=!paint;
  $("writing").hidden=!node?.matches("text,tspan")||!!node?.childElementCount;
  $("removeText").hidden=!draft.labels.some(item=>item.id===selected);
  $("fonts").hidden=$("removeText").hidden;
  $("removeSticker").hidden=node?.dataset.attachment!=="sticker";
  if(!$("writing").hidden&&$("caption").value!==node.textContent)$("caption").value=node.textContent;
  if(paint){
    const color=swatchColor(node,paint);
    $("tone").textContent=palettes.get(color)||color;
    $("paintLabel").textContent=paint==="stroke"?"线条颜色":node.id==="scarf"?"只改围巾":"填充颜色";
    if(colorRE.test(color))$("color").value=color;
    for(const btn of $("colors").querySelectorAll("button"))btn.setAttribute("aria-pressed",String(btn.dataset.dye===color));
  }
  $("scale").value=v.scale??100;
  $("size").textContent=$("scale").value+"%";
  $("rotate").value=v.angle??0;
  $("degree").textContent=$("rotate").value+"°";
  $("position").textContent="位移  "+Math.round(v.dx||0)+" , "+Math.round(v.dy||0);
  $("reset").disabled=!d.edits[selected];
  $("zoom").value=d.frame.zoom;
  $("zoomVal").textContent=d.frame.zoom+"%";
  $("aspect").textContent=sizes[d.frame.kind];
  for(const btn of $("frames").children)btn.setAttribute("aria-pressed",String(btn.dataset.frame===d.frame.kind));
  for(const btn of $("places").children)btn.setAttribute("aria-pressed",String(object(current,btn.dataset.scene).getAttribute("display")!=="none"));
  syncLetters(node,d);
  syncAlbum(d);
  document.querySelector("aside").inert=viewing;
  syncActions();fit();syncSpace(d);
}
// Caption suggestions are computed on a copy and never move text without a click.
let letterTask=0,letterTimer,letterCache,letterKey="",letterWork=null,inkColor="";
const positions=[...$("positions").querySelectorAll("button")];
function cancelLetters(){
  clearTimeout(letterTimer);letterTask++;letterCache=null;letterKey="";letterWork=null;
}
function pendingLetters(note){
  for(const btn of positions){
    btn.disabled=true;btn.removeAttribute("data-best");btn.removeAttribute("aria-pressed");
    btn.querySelector("canvas").getContext("2d").clearRect(0,0,192,124);
  }
  $("legibility").textContent=note;$("readingDetail").textContent="";
  $("fitNote").textContent="";$("inkSwap").hidden=true;
  $("typeset").dataset.state="pending";
}
function syncLetters(node,d){
  const writing=!viewing&&!$("writing").hidden,added=writing&&!$("removeText").hidden;
  const previous=!$("letterPanel").hidden;
  $("letterPanel").hidden=!writing;
  $("typeset").hidden=!added;
  const inkParent=writing?$("wordInk"):$("objects");
  if($("paint").parentNode!==inkParent)inkParent.insertBefore($("paint"),writing?null:$("pose"));
  const aside=document.querySelector("aside");
  aside.classList.toggle("lettering",writing);
  aside.classList.toggle("withNotes",d.labels.length>0);
  if(writing!==previous)aside.scrollTop=0;
  if(!added){if(letterKey)cancelLetters();return;}
  const key=json([selected,d]);
  if(key===letterKey)return;
  letterKey=key;letterWork=null;clearTimeout(letterTimer);
  const task=++letterTask,id=selected;
  if(!node.textContent.trim()){pendingLetters("输入文字后可预览排版");return;}
  pendingLetters("正在试排…");
  letterTimer=setTimeout(async()=>{
    if(task!==letterTask||!object(current,id))return;
    try{
      const text=object(current,id);
      const view=frame(d),circle=d.frame.kind==="avatar";
      const [width,height]=frameSize(d).map(v=>v/Number($("res").value));
      const k=Math.min(1440/Math.max(width,height),Math.max(1,680/Math.max(width,height)));
      const w=Math.max(1,Math.round(width*k)),h=Math.max(1,Math.round(height*k));
      const back=clone(d);back.labels=back.labels.filter(note=>note.id!==id);delete back.edits[id];
      const baseKey=json([sourceHash,back,w,h]);
      const subject=book==="water"?"winter-pet":book==="paper"?"paper-pet":isCat?"layer-cat":base.dataset.focus||null;
      if(letterCache?.key!==baseKey){
        letterCache={key:baseKey,value:DailyLayout.background(renderCopy(back),w,h,subject)};
      }
      const others=back.labels.map(item=>object(current,item.id));
      const v=clone(d.edits[id]||{}),bg=await letterCache.value;
      if(task!==letterTask)return;
      const result=await DailyLayout.analyze(text,v,view,circle,bg,others);
      if(task!==letterTask||selected!==id)return;
      const {current:reading,choices,recommended}=result;
      const pct=n=>(100*n).toFixed(1).replace(/\.0$/,"")+"%";
      const describe=c=>c.cut?"文字超出画幅":c.overlap?"与其他文字重叠":c.unknown?"背景透明或样本不足":"低对比笔画 "+pct(c.ink.low)+(c.near?" · 靠近"+(label(object(base,subject))||"主体"):"");
      letterWork=result;
      for(const [i,btn] of positions.entries()){
        const c=choices[i],name=btn.querySelector("span").textContent;
        DailyLayout.paint(btn.querySelector("canvas"),c,bg,circle);
        btn.disabled=c.cut;
        btn.toggleAttribute("data-best",c===recommended);
        btn.setAttribute("aria-pressed",String(Math.abs((c.edit.dx||0)-(v.dx||0))<.01&&Math.abs((c.edit.dy||0)-(v.dy||0))<.01&&(c.edit.scale||100)===(v.scale||100)));
        btn.title=name+" · "+describe(c)+(c===recommended?" · 建议位置":"");
        btn.setAttribute("aria-label",btn.title);
      }
      const shrinks=choices.some(c=>(c.edit.scale||100)<(v.scale||100));
      $("fitNote").textContent=choices.every(c=>c.cut)?"请缩短文字":shrinks?"选位置会缩小文字":"点击应用，可撤销";
      $("legibility").textContent=describe(reading);
      $("typeset").dataset.state=reading.cut||reading.overlap||reading.near||reading.unknown||reading.ink.low>=.1?"warn":"ready";
      $("readingDetail").textContent=choices.map((c,i)=>["上","中","下"][i]+" · "+describe(c)).join("\n");
      $("inkSwap").hidden=!reading.swap;
      if(reading.swap){
        inkColor=reading.swap.value;
        $("inkSwap").textContent="换"+reading.swap.name;
        $("inkSwap").title="当前位置换色后，低对比笔画约 "+pct(reading.swap.low);
      }
    }catch(err){
      if(task===letterTask){
        letterCache=null;pendingLetters("此处暂时无法试排，可手动拖动文字。");
        $("typeset").dataset.state="unavailable";
      }
    }
  },160);
}
for(const [i,btn] of positions.entries())btn.onclick=()=>{
  const edit=letterWork?.choices[i].edit;
  if(!edit||btn.disabled||moving||btn.getAttribute("aria-pressed")==="true")return;
  change(()=>{draft.edits[selected]=clone(edit);panning=showBounds=false;});
};
$("inkSwap").onclick=()=>{if(letterWork?.current.swap&&!moving)paintWith(inkColor);};
$("finishText").onclick=()=>{
  const id=book==="water"?"winter-pet":book==="paper"||isCat?"scarf":layers.find(n=>visibleNode(object(current,n.id))&&!n.matches("text,tspan"))?.id;
  choose(id||"",false);
};

function refresh() {
  current=renderCopy(displayDraft(),true);
  current.style.display="block";
  art.replaceChildren(current);
  sync();
}
function showOriginal(){
  if(locked||!base)return;
  finish();viewing=!viewing;showBounds=false;
  refresh();
}
// Layer coordinates are in the source SVG, never in screen pixels. Follow
// deltas are converted through portrait transforms without changing the source.
let spatial=false,spaceModel=null,spaceEpoch=0,spaceTimer;
function owningId(id){
  const n=object(base,id);
  if(!n)return id;
  let p=n;
  while(p.parentNode&&p.parentNode!==base)p=p.parentNode;
  return p.id;
}
function placementMatrix(id,kind){
  return kind==="card"&&cardBox&&cardMatrix(object(base,id))||new DOMMatrix();
}
function vector(m,x,y){return [m.a*x+m.c*y,m.b*x+m.d*y];}
function tiedMove(id,snapshot,dx,dy,live=false,dest=draft){
  const group=DailySpace.family(DailySpace.links(base,snapshot),id);
  const kind=snapshot.frame.kind;
  const delta=vector(placementMatrix(id,kind),dx,dy);
  for(const key of group){
    const [x,y]=key===id?[dx,dy]:vector(placementMatrix(key,kind).inverse(),...delta);
    if(!Number.isFinite(x+y))continue;
    const old=snapshot.edits[key],v=edits(dest,key);
    moveBy(v,(old?.dx||0)+x,(old?.dy||0)+y);
    if(live)applyEdit(object(current,key),key,v,cardBox&&kind==="card");
    if(!Object.keys(v).length)delete dest.edits[key];
  }
  if(live&&book)DailyArt.trail(current,draft,book);
}
function alignFrame(nextKind){
  const graph=DailySpace.links(base,draft),kind=draft.frame.kind;
  if(kind===nextKind||!cardBox)return graph;
  const shift=id=>{
    const node=object(current,id);
    if(!node||!visibleNode(node))return [0,0];
    const {cx,cy}=DailySpace.bounds(current,node);
    const m=placementMatrix(id,nextKind).multiply(placementMatrix(id,kind).inverse());
    const pt=new DOMPoint(cx,cy).matrixTransform(m);
    return [pt.x-cx,pt.y-cy];
  };
  for(const [id,parent] of graph){
    let top=parent;
    while(graph.has(top))top=graph.get(top);
    const [x,y]=shift(top),[a,b]=shift(id);
    const [dx,dy]=vector(placementMatrix(id,nextKind).inverse(),x-a,y-b);
    if(!Number.isFinite(dx+dy)||!round(dx)&&!round(dy))continue;
    const v=edits(draft,id);moveBy(v,(v.dx||0)+dx,(v.dy||0)+dy);
  }
  return graph;
}
function pieceName(node,d){
  const known={"window-glow":"窗光","snowfall":"雪花","snow-trail":"脚印","paper-fibres":"纸纹"};
  const note=d.labels.find(n=>n.id===node.id);
  if(note)return "文字 · "+(d.edits[note.id]?.text||"空白").slice(0,18);
  return known[node.id]||label(node)||"物件";
}
const isDecoration=n=>n.dataset.decoration==="true"||["paper-fibres","layer-paper","snowfall"].includes(n.id);
function plainItems(d,root=current){
  const nodes=[...layers,...d.labels.map(n=>object(root,n.id))];
  return DailySpace.ordered(nodes,d).filter(n=>{
    const live=object(root,n.id);
    return live&&!live.closest('[display="none"]')&&getComputedStyle(live).display!=="none";
  });
}
const percent=x=>x==null?"—":Math.round(x*100)+"%";
function readSpace(){
  const s=spaceModel;if(!s)return;
  const item=s.lookup.get(owningId(selected)),val=item?.value;
  $("pieceName").textContent=item?.name||"选择物件";
  $("centers").textContent=val?percent(val.x)+"，"+percent(val.y):"—";
  $("inside").textContent=percent(val?.inFrame);
  $("covered").textContent=percent(val?.obscured);
  $("inside").classList.toggle("warn",val?.inFrame<.985);
  const contact=val?.contact;
  const surface=s.lookup.get(contact?.support)?.name||"支撑层";
  const notes=[];
  if(contact)notes.push(({on:"落在"+surface,off:"已离开"+surface,behind:"在"+surface+"后方",unknown:"未测到支撑面",outside:"接触点在画外"})[contact.state]);
  const blocker=val?.blockers.find(b=>b.share>=.01);
  if(blocker)notes.push("主要遮挡来自"+s.lookup.get(blocker.id).name+" "+percent(blocker.share));
  if(item&&val){
    const cut=[...DailySpace.family(s.graph,item.id)].filter(k=>k!==item.id&&s.lookup.get(k)?.value?.inFrame<.985);
    if(cut.length)notes.push(cut.length+" 个跟随物件被裁切");
  }
  $("spaceNote").textContent=notes.join(" · ");
  $("spaceNote").classList.toggle("warn",!!contact&&contact.state!=="on");
  $("covered").classList.toggle("warn",val?.obscured>.8);
  const moved=draft.edits[item?.id];
  const cropped=val&&val.inFrame<.999;
  $("recenter").textContent=cropped?"移回画内":"回到原位";
  $("recenter").disabled=!item?.move||!val||(!cropped&&!moved?.dx&&!moved?.dy)||viewing;
  const idx=s.movable.indexOf(item);
  $("forward").disabled=idx<=0||viewing;
  $("backward").disabled=idx<0||idx>=s.movable.length-1||viewing;
}
function selectSpace(){
  const s=spaceModel;if(!s)return;
  const id=owningId(selected),item=s.lookup.get(id),parent=s.graph.get(id);
  const family=DailySpace.family(s.graph,id);
  const leader=$("leader");leader.replaceChildren(new Option("独立移动",""));
  for(const row of s.items){
    row.button.setAttribute("aria-pressed",String(row.id===id));
    if(!row.move||family.has(row.id)||!object(base,row.id))continue;
    leader.add(new Option(row.name+(item?.deps.includes(row.id)?" · 工程关联":""),row.id));
  }
  if(parent&&!s.lookup.has(parent))leader.add(new Option("暂时隐藏的物件",parent));
  leader.value=parent||"";leader.disabled=!item?.move||leader.options.length<2||viewing;
  const deps=item?.deps.filter(k=>s.lookup.get(k)?.move).map(k=>s.lookup.get(k).name)||[];
  const hints=[];
  $("motionRow").hidden=!parent||!object(base,id);
  if(parent){
    const mode=DailyCompose.mode(base,draft,id,parent,coastal);
    $("motion").value=mode;
    hints.push((mode==="floor"?"跟随大小和宽度，方向不变":mode==="attach"?"随上级同转、同缩、同变形":"跟随平移")+"，单独拖动可调间距");
  }
  if(family.size>1)hints.push("带动 "+(family.size-1)+" 个物件");
  if(!parent&&deps.length)hints.push("工程关联了"+deps.join("、")+"，选中后才跟随");
  $("tieHint").textContent=hints.join("。")||"选择要跟随的物件，保持现在的间距。";
  readSpace();syncComposition();
}
function syncSpace(d){
  if(!spatial&&!composing||viewing){
    if(spaceModel){clearTimeout(spaceTimer);spaceEpoch++;spaceModel=null;}
    return;
  }
  const key=json([sourceHash,d]);
  if(spaceModel?.key===key){selectSpace();return;}
  const epoch=++spaceEpoch;
  clearTimeout(spaceTimer);
  const graph=DailySpace.links(base,d);
  const nodes=plainItems(d).reverse();
  const items=nodes.map(n=>{
    const button=el("button"),thumb=el("canvas"),name=pieceName(n,d);
    thumb.width=96;thumb.height=72;
    const desc=el("span",name),note=el("small"),status=el("em");
    button.className="piece";button.dataset.piece=n.id;button.title=name;
    button.disabled=!DailySpace.movable(n);
    button.onclick=()=>choose(n.id);
    desc.append(note);button.append(thumb,desc,status);
    const deps=(n.dataset.dependsOn||"").split(/\s+/).filter(Boolean);
    const decoration=isDecoration(n);
    return {id:n.id,name,button,thumb,note,status,deps,decoration,move:!button.disabled,order:DailySpace.orderable(n)};
  });
  const lookup=new Map(items.map(item=>[item.id,item]));
  for(const item of items){
    const boss=lookup.get(graph.get(item.id));
    const kids=items.filter(a=>graph.get(a.id)===item.id);
    item.note.textContent=item.decoration?"装饰纹理":!item.move?"固定图层":boss?"跟随 "+boss.name:kids.length?"带动 "+kids.map(a=>a.name).join("、"):"";
  }
  const movable=items.filter(row=>row.order);
  spaceModel={key,items,movable,lookup,graph};
  $("objectsList").replaceChildren(...items.map(row=>row.button));
  $("saveMap").disabled=true;
  $("spacePanel").dataset.state="measuring";
  selectSpace();
  const root=current,view=frame(d),circle=d.frame.kind==="avatar";
  const active=()=>spaceEpoch===epoch;
  spaceTimer=setTimeout(async()=>{
    if(!active())return;
    const sample=await DailySpace.inspectAll(root,items,view,circle,active,(item,result)=>{
      item.value=result;
      item.status.textContent=item.decoration?"":!result?"未测":result.inFrame<.01?"画外":result.inFrame<.985?"画内 "+percent(result.inFrame)
        :result.obscured>.08?"被挡 "+percent(result.obscured):"";
      const finding=proportions(item);
      const flag=finding?.size==="large"?"偏大":finding?.size==="small"?"偏小":finding?.stretch?"拉伸":finding?.warp?"扭曲":"";
      if(flag)item.status.textContent=flag;
      item.status.classList.toggle("warn",!!result&&result.inFrame<.8||!!flag);
      if(item.id===owningId(selected))readSpace();
    });
    if(active()){
      spaceModel.sample=sample;spaceModel.ready=true;syncPair();
      $("saveMap").disabled=false;$("spacePanel").dataset.state="ready";
    }
  },90);
}
$("leader").onchange=e=>{
  const id=owningId(selected),parent=e.target.value;
  if(!spaceModel?.lookup.get(id)?.move||moving)return;
  const next=clone(draft);
  DailyCompose.clearMode(next,id);
  next.follow??={};
  if(parent===(object(base,id)?.dataset.follow||""))delete next.follow[id];
  else next.follow[id]=parent;
  if(!Object.keys(next.follow).length)delete next.follow;
  try{DailySpace.validate(base,next);}catch(err){message(err.message);selectSpace();return;}
  change(()=>{draft=next;showBounds=true;});
};
function reorder(dir){
  if(!spaceModel||moving)return;
  const list=spaceModel.movable.map(n=>n.id),i=list.indexOf(owningId(selected)),j=i+dir;
  if(i<0||!list[j])return;
  [list[i],list[j]]=[list[j],list[i]];
  change(()=>{
    const ordered=[...layers,...draft.labels.map(n=>object(current,n.id))].filter(DailySpace.orderable);
    const visible=new Set(list);
    const order=DailySpace.ordered(ordered,draft).map(n=>visible.has(n.id)?list.pop():n.id);
    if(same(order,ordered.map(n=>n.id)))delete draft.stack;else draft.stack=order;
  });
}
$("forward").onclick=()=>reorder(-1);$("backward").onclick=()=>reorder(1);
$("recenter").onclick=()=>{
  const id=owningId(selected),value=spaceModel?.lookup.get(id)?.value;if(!value||moving)return;
  if(value.inFrame>=.999){
    const v=draft.edits[id];
    change(()=>{tiedMove(id,clone(draft),-(v?.dx||0),-(v?.dy||0));panning=false;showBounds=true;});
    return;
  }
  const [x,y,w,h]=frame(draft),[,,bw,bh]=value.bbox;
  const align=(p,start,size,length)=>length>=size||draft.frame.kind==="avatar"?start+size/2:
    clamp(p,start+length/2+Math.min(size*.025,(size-length)/2),start+size-length/2-Math.min(size*.025,(size-length)/2));
  const delta=vector(placementMatrix(id,draft.frame.kind).inverse(),align(value.cx,x,w,bw)-value.cx,align(value.cy,y,h,bh)-value.cy);
  change(()=>{tiedMove(id,clone(draft),...delta);panning=false;showBounds=true;});
  if(bw>w||bh>h)message("已居中，物件比画幅大，可在细调中缩小。");
};
$("saveMap").onclick=()=>{
  if(!spaceModel||$("saveMap").disabled)return;
  const offset=row=>{
    const parent=spaceModel.lookup.get(spaceModel.graph.get(row.id))?.value;
    return parent&&row.value?[round(row.value.cx-parent.cx),round(row.value.cy-parent.cy)]:null;
  };
  const objects=spaceModel.items.map((row,i)=>({
    id:row.id,name:row.name,frontRank:i+1,dependsOn:row.deps,follow:spaceModel.graph.get(row.id)||null,
    offsetFromLeader:offset(row),motion:DailyCompose.mode(base,draft,row.id,spaceModel.graph.get(row.id),coastal),
    localPose:poseReport(row.id),effectivePose:effectivePose(row.id),proportions:proportions(row),matter:draft.matter?.[row.id]||null,
    locked:!row.move,decoration:row.decoration,measurement:row.value||null
  }));
  const report={format:"daily-position-1",viewBox:frame(draft),circle:draft.frame.kind==="avatar",
    comparison:pairReport(),units:"bbox = SVG x y width height. cx,cy = SVG center. offsetFromLeader = center delta in SVG units. x,y = fractions of frame. inFrame, visible = fractions of total alpha. obscured = fraction of in-frame alpha. All sampled. comparison.separation.gap = approximate fraction of frame width. overlap = common pixels / back layer pixels. localPose settings are layer adjustments. worldMatrix and anchor include all transforms. effectivePose is relative to the original layer in this frame, including inherited changes.",objects};
  download(new Blob([JSON.stringify(report,null,2)],{type:"application/json"}),".positions.json");
};

// The editor and the suggested compositions use the same pivot and pose logic.
let composing=false,coastal=false,posePeer="",deformFor="",planTimer,planKey,plans=[];
const zeroPose={scale:100,angle:0,widthPct:100,lean:0,flip:0};
const plainPose=id=>({ ...zeroPose,...draft.edits[id] });
const poseEligible=n=>!!(n?.move&&!n.decoration&&object(base,n.id)&&!object(base,n.id).hasAttribute("data-scene"));
const motionLabel={move:"仅平移",attach:"贴合",floor:"贴地"};
function petAnchor(id){
  return isCat&&id==="layer-cat"||book==="water"&&id==="winter-pet"||book==="paper"&&id==="paper-pet";
}
function posePoint(id){
  if(petAnchor(id)||book==="paper"&&id==="paper-bird")return [0,0];
  return DailyCompose.pivot(object(current,id),coastal);
}
function poseChange(d,id,values){
  return DailyCompose.pose(base,d,id,values,posePoint(id),key=>placementMatrix(key,d.frame.kind),coastal);
}
function updatePose(values,live=false){
  if(!selected||!active()||moving)return;
  change(()=>{
    const source=object(base,selected);
    if(!source||source.parentNode!==base){
      for(const [key,value] of Object.entries(values))tweak(selected,key,value);
    }else if(!poseChange(draft,selected,values)){
      message("这个图层的变换无法安全联动，已保留原状。");
      return;
    }
    showBounds=panning=false;
  },live);
}
function setMotion(key){
  if(moving||!spaceModel)return;
  const id=owningId(selected),parent=spaceModel.graph.get(id);
  if(!parent||!object(base,id))return;
  change(()=>{
    DailyCompose.clearMode(draft,id);
    if(key!==DailyCompose.mode(base,draft,id,parent,coastal)){
      draft.motion??={};draft.motion[id]=key;
    }
  });
}
$("motion").onchange=e=>setMotion(e.target.value);
for(const [id,key] of [["scale","scale"],["rotate","angle"],["poseScale","scale"],["poseAngle","angle"],["poseWidth","widthPct"],["poseLean","lean"]]){
  $(id).oninput=e=>updatePose({[key]:+e.target.value},true);
  $(id).onchange=finish;$(id).onblur=finish;
}
$("resetPose").onclick=()=>{deformFor="";updatePose(zeroPose);};
$("poseFlip").onclick=()=>updatePose({flip:draft.edits[selected]?.flip?0:1});
$("distort").onchange=e=>{
  deformFor=e.target.checked?selected:"";
  if(!deformFor)updatePose({widthPct:100,lean:0});
  else $("distortControls").hidden=false;
};
$("poseObject").onchange=e=>choose(e.target.value,false);
$("posePeer").onchange=e=>{posePeer=e.target.value;syncPair();syncPlans();drawGuide();};
$("guideOn").onchange=()=>{showBounds=false;outline();};
$("editFollow").onclick=()=>panel("pieces");
function poseRows(){
  return spaceModel.items.filter(poseEligible);
}
function effectivePose(id){
  return DailyCompose.effective(object(base,id),draft.edits[id]||{},placementMatrix(id,draft.frame.kind));
}
function effectText(p){
  if(!p)return "";
  const short=n=>Number(n.toFixed(1));
  const size=p.distorted?"宽 "+short(p.widthPct)+"% · 高 "+short(p.heightPct)+"%":"等比 "+short(p.heightPct)+"%";
  return [size,"转角 "+short(p.angleDeg)+"°",short(p.leanDeg)&&"斜切 "+short(p.leanDeg)+"°",p.mirror&&"已翻转"].filter(Boolean).join(" · ");
}
function heroId(){
  if(draft.hero!==undefined)return draft.hero;
  return base.dataset.focus||(book==="paper"?"paper-pet":book==="water"?"winter-pet":isCat?"layer-cat":"");
}
// Editorial prompts, not constraints. Test the full silhouette, separately
// from crop and occlusion. No penalty for a naturally distant accessory.
function proportions(row){
  if(!poseEligible(row)||!row.value)return null;
  const e=effectivePose(row.id),p=draft.matter?.[row.id];
  if(!e)return null;
  const [,,w,h]=frame(draft),[,,bw,bh]=row.value.bbox;
  const hero=heroId()===row.id,span=Math.max(bw/w,bh/h);
  const previewPx=Math.round(320*Math.max(bw,bh)/Math.max(w,h));
  const scale=e.equivalentScalePct;
  const wide=span>1.02&&row.value.inFrame<.985;
  const sourceView=draft.frame.kind==="source"&&draft.frame.zoom===100;
  const large=(wide&&(scale>105||hero&&sourceView))||scale>=180&&span>.72;
  const small=hero&&span<.14||scale<=45&&(span<.18||previewPx<32);
  const size=large?"large":small?"small":null;
  return {hero,previewPx,frameSpan:round(span),size,stretch:e.stretchRatio>=1.28,
    stretchRatio:e.stretchRatio,warp:!!(p?.twist||p?.bulge)};
}
function syncProportions(row){
  const test=proportions(row),id=row?.id;
  $("asHero").checked=id===heroId();
  $("sizePreview").textContent=test?"缩略时长边约 "+test.previewPx+" px":spaceModel?.ready?"未测到轮廓":"正在测量轮廓…";
  $("poseAlert").hidden=true;
  if(!test)return;
  const v=plainPose(id),p=draft.matter?.[id],notes=[];
  const {frameSpan,size,stretch,stretchRatio,warp}=test;
  if(size){
    const [,,w,h]=frame(draft),[,,bw,bh]=row.value.bbox;
    notes.push((size==="large"?"可能偏大":"可能偏小")+"，"+(bw/w>bh/h?"物件宽度约为画宽的 ":"物件高度约为画高的 ")+percent(frameSpan));
  }
  if(stretch)notes.push("拉伸较明显，两个主方向的缩放比为 "+stretchRatio.toFixed(2)+" 倍");
  if(p?.twist)notes.push("旋扭 "+p.twist+"°");
  if(p?.bulge)notes.push((p.bulge>0?"鼓起 ":"内收 ")+Math.abs(p.bulge)+"%");
  if(p?.melt)notes.push(DailyMatter.labels[p.kind]+"融化 "+p.melt+"%");
  if(!notes.length)return;
  const parent=spaceModel.graph.get(id);
  const inherited=(size||stretch)&&v.carry&&parent&&spaceModel.lookup.get(parent);
  if(inherited)notes.push("含上级「"+inherited.name+"」的变化");
  $("poseAdvice").textContent=notes.join("。");
  $("poseAlert").dataset.tone=size||stretch?"check":"info";
  $("restoreSize").hidden=!size||v.scale===100;
  $("suitSize").hidden=!size||suggestSize(test)===v.scale;
  $("suitSize").textContent="试 "+suggestSize(test)+"%";
  $("restoreRatio").hidden=!stretch||!v.lean&&v.widthPct===100;
  $("restoreWarp").hidden=!warp;
  $("editSource").hidden=!inherited;
  $("poseAlert").hidden=false;
}
function suggestSize(test){
  const span=test.hero ? .54 : test.size==="large" ? .62 : .20;
  return clamp(Math.round(plainPose(selected).scale*span/test.frameSpan),10,300);
}
$("asHero").onchange=e=>change(()=>{draft.hero=e.target.checked?selected:"";});
$("restoreSize").onclick=()=>updatePose({scale:100});
$("suitSize").onclick=()=>{
  const test=proportions(spaceModel?.lookup.get(selected));
  if(test?.size)updatePose({scale:suggestSize(test)});
};
$("restoreRatio").onclick=()=>{deformFor="";updatePose({lean:0,widthPct:100});};
$("restoreWarp").onclick=()=>change(()=>{
  const p=draft.matter?.[selected];
  if(p)DailyMatter.set(draft,selected,{...p,twist:0,bulge:0});
});
$("editSource").onclick=()=>{
  const parent=spaceModel?.graph.get(selected);
  if(parent)choose(parent,false);
};
function syncComposition(){
  if(!composing||!spaceModel||viewing)return;
  const s=spaceModel,choices=poseRows();
  $("poseEditor").hidden=!choices.length;
  $("comparePlans").disabled=!choices.length;
  if(!choices.length){
    $("planHint").textContent="没有可移动的画面物件。可先在画面里加一张贴图。";
    clearStrip();return;
  }
  const row=choices.find(a=>a.id===selected);
  if(!row){
    $("poseObject").replaceChildren(new Option("请选择物件",""),...choices.map(n=>new Option(n.name,n.id)));
    $("planHint").textContent="选择一个画面物件试摆。题字请到「画面」里调整。";
    $("comparePlans").disabled=true;
    clearStrip();
    $("poseTools").hidden=true;return;
  }
  $("poseTools").hidden=false;
  const id=row.id,v=plainPose(id),parent=s.graph.get(id);
  $("poseObject").replaceChildren(...choices.map(n=>new Option(n.name,n.id)));
  $("poseObject").value=id;
  const family=DailySpace.family(s.graph,id);
  const peers=choices.filter(a=>a.id!==id);
  const independent=peers.filter(a=>!s.graph.has(a.id)&&!family.has(a.id)&&!object(base,a.id)?.dataset.scene);
  if(!peers.some(n=>n.id===posePeer)){
    const preferred=coastal?(id==="layer-glass"?"layer-lemons":"layer-glass"):book==="paper"?(id==="paper-pet"?"paper-bird":"paper-pet"):isCat?"layer-ledge":parent;
    posePeer=peers.find(n=>n.id===preferred)?.id||independent[0]?.id||peers[0]?.id||"";
  }
  $("pairRow").hidden=!posePeer;
  $("pairLabel").textContent=posePeer?"参照物件":"物件关系";
  $("posePeer").replaceChildren(...peers.map(n=>new Option(n.name,n.id)));
  $("posePeer").value=posePeer;
  const n=object(base,id),mode=DailyCompose.mode(base,draft,id,parent,coastal);
  const anchor=petAnchor(id)?"脚下":n.dataset.pivot?"指定点":n.dataset.contact?"落点":coastal&&id==="layer-boat"?"水线":coastal&&["layer-shadow","layer-coaster","layer-wake","layer-straw","layer-slice"].includes(id)?"连接点":"中心";
  const expected=posePoint(id),saved=v.px!==undefined&&Math.hypot(v.px-expected[0],v.py-expected[1])>.01;
  const effect=effectivePose(id);
  const p=draft.matter?.[id];
  $("pivotReadout").textContent="绕"+(saved?"原有支点":anchor)+"调整"+(effect?.mirror?" · 已翻转":"")+(effect?.distorted||p?.twist||p?.bulge||p?.melt?" · 已变形":"");
  $("poseEffect").hidden=!v.carry||!effect;
  $("poseEffect").textContent=v.carry&&effect?"含联动　"+effectText(effect):"";
  for(const [slider,output,value,units] of [["poseScale","poseSize",v.scale,"%"],["poseAngle","poseDeg",v.angle,"°"],
    ["poseWidth","widthReadout",v.widthPct,"%"],["poseLean","leanReadout",v.lean,"°"]]){
    $(slider).value=value;$(output).textContent=value+units;
  }
  $("poseFlip").setAttribute("aria-pressed",String(!!v.flip));
  const distorted=deformFor===id||!!v.lean||v.widthPct!==100;
  $("distort").checked=distorted;
  $("distortControls").hidden=!distorted;
  $("resetPose").disabled=!DailyCompose.hasPose(v);
  const guide=[];
  if(mode)guide.push(motionLabel[mode]+"跟随"+(s.lookup.get(parent)?.name||"上级物件"));
  if(family.size>1){
    const groups={attach:[],floor:[],move:[]};
    for(const [child,leader] of s.graph)if(leader===id&&s.lookup.has(child))
      groups[DailyCompose.mode(base,draft,child,leader,coastal)].push(s.lookup.get(child).name);
    for(const [key,list] of Object.entries(groups))if(list.length)guide.push(list.join("、")+motionLabel[key]);
  }
  if(v.carry)guide.push("滑杆只调本层");
  $("poseHint").textContent=guide.join("。")||"保持原比例缩放，拖动画中物件可以换位。";
  syncPair();syncPlans();drawGuide();
}
function syncPair(){
  if(!composing||!spaceModel)return;
  const s=spaceModel,a=s.lookup.get(selected),b=s.lookup.get(posePeer);
  syncProportions(a);
  const x=a?.value,y=b?.value;
  const together=DailySpace.family(s.graph,selected).has(posePeer);
  const valid=!!(x&&y&&s.sample);
  const stats=valid?DailyCompose.pair(s.sample,a.id,b.id):null;
  const warn=[];
  if(x?.contact){
    if(x.contact.state!=="on")warn.push("接触点未落在支撑面上");
    else if(draft.edits[selected]?.angle)warn.push("物件已转动，请检查底边是否悬空");
  }
  if(x?.inFrame<.985)warn.push("画内保留 "+percent(x.inFrame));
  if(x){
    const cuts=[...DailySpace.family(s.graph,selected)].filter(k=>k!==selected&&s.lookup.get(k)?.value?.inFrame<.985);
    if(cuts.length)warn.push(cuts.map(k=>s.lookup.get(k).name).join("、")+"有裁切");
  }
  if(x?.obscured>.35)warn.push("被挡 "+percent(x.obscured));
  $("poseWarning").textContent=warn.join(" · ");
  const direction=(x&&y)?(Math.abs(x.cx-y.cx)<1?"":x.cx<y.cx?"左":"右")+(Math.abs(x.cy-y.cy)<1?"":x.cy<y.cy?"上":"下")||"同心":"—";
  $("pairDir").textContent=direction;
  $("pairSize").textContent=x&&y?(x.bbox[3]/y.bbox[3]).toFixed(2)+" 倍":"—";
  $("pairKind").textContent=stats?.overlap?"后层重叠":"间距 / 画宽";
  const fraction=stats&&(stats.overlap||stats.gap);
  $("pairGap").textContent=stats?(fraction>0&&fraction<.0005?"<0.1%":(fraction*100).toFixed(1)+"%"):"—";
  const summary=stats?.overlap?s.lookup.get(stats.front).name+"在前，覆盖"+s.lookup.get(stats.back).name+"的部分轮廓"
    :stats?stats.gap<.006?"边缘接近相切，留意是否需要拉开":"比较两层画内轮廓，间距取最近处"
    :s.ready?"画外、过于透明或没有测到轮廓":"正在测量轮廓…";
  $("pairNote").textContent=summary+(together?"。参照物会一起移动，交换两者再调距离。":"");
  for(const button of $("pairTools").children)button.disabled=!x||!y||together;
  $("composePanel").dataset.state=s.ready?"ready":"measuring";
}
function adjustPair(action){
  if(!composing||moving||!spaceModel)return;
  const a=spaceModel.lookup.get(selected)?.value,b=spaceModel.lookup.get(posePeer)?.value;
  if(!a||!b||DailySpace.family(spaceModel.graph,selected).has(posePeer))return;
  let x=b.cx-a.cx,y=b.cy-a.cy;
  if(action==="baseline"){
    x=0;y=b.bbox[1]+b.bbox[3]-a.bbox[1]-a.bbox[3];
  }else{
    const length=Math.hypot(x,y),step=Math.min(...frame(draft).slice(2))*.045;
    const delta=action==="nearer"?Math.min(length,step):-step;
    x=length?delta*x/length:delta;y=length?delta*y/length:0;
  }
  const local=vector(placementMatrix(selected,draft.frame.kind).inverse(),x,y);
  if(local.every(Number.isFinite))change(()=>{tiedMove(selected,clone(draft),...local);showBounds=panning=false;});
}
for(const id of ["nearer","farther","baseline"])$(id).onclick=()=>adjustPair(id);
function drawGuide(){
  const g=$("guide"),node=active();
  g.hidden=!composing||!$("guideOn").checked||!node||!base||viewing||panning;
  if(g.hidden)return;
  const [x,y,w,h]=frame(draft),svg=shape("svg",{viewBox:[x,y,w,h].join(" "),"pointer-events":"none"});
  const scale=w/Math.max(1,$("paper").clientWidth);
  for(const t of [1/3,2/3])svg.append(shape("path",{d:"M"+(x+t*w)+" "+y+"v"+h+"M"+x+" "+(y+t*h)+"h"+w,stroke:"#fff","stroke-width":scale,opacity:".85"}));
  const v=draft.edits[selected],local=v?.px!==undefined?[v.px,v.py]:posePoint(selected);
  const [px,py]=DailyCompose.point(current.getScreenCTM().inverse().multiply(node.getScreenCTM()),local);
  const peer=object(current,posePeer);
  if(peer&&peer!==node){
    const b=DailySpace.bounds(current,peer);
    svg.append(shape("line",{x1:px,y1:py,x2:b.cx,y2:b.cy,stroke:"#fff","stroke-width":1.6*scale,"stroke-dasharray":[5*scale,4*scale].join(" ")}));
    svg.append(shape("circle",{cx:b.cx,cy:b.cy,r:4*scale,stroke:"#fff","stroke-width":2*scale,fill:"#21504d"}));
  }
  svg.append(shape("circle",{cx:px,cy:py,r:6*scale,fill:"#de542c",stroke:"#fff","stroke-width":2*scale}));
  g.replaceChildren(svg);
}
// Build disposable proposals from this draft. A preview never changes a
// follower's offsets, commits a crop, or edits the underlying project.
function canStageCoast(){
  if(!coastal||draft.frame.kind!=="source"||draft.frame.zoom!==100)return false;
  const links=spaceModel.graph;
  return ["glass","lemons","boat"].every(name=>spaceModel.lookup.has("layer-"+name)&&!links.has("layer-"+name))
    &&["slice","straw","shadow","coaster"].every(name=>links.get("layer-"+name)==="layer-glass")
    &&links.get("layer-wake")==="layer-boat";
}
function shiftDraft(d,id,dx,dy){
  const local=vector(placementMatrix(id,d.frame.kind).inverse(),dx,dy);
  if(!local.every(Number.isFinite))throw Error("无法换算画框位置");
  tiedMove(id,d,...local,false,d);
}
function albumPlan(d,steps){
  for(const [name,x,y,scale,angle=0,flip=0] of steps){
    const id=coastal?"layer-"+name:name;
    if(name==="straw"){
      if(!poseChange(d,id,{angle:x}))throw Error("无法转动吸管");
      continue;
    }
    if(!poseChange(d,id,{...zeroPose,scale,angle,flip}))throw Error("无法变换此组");
    const m=DailyCompose.matrix(object(base,id),d.edits[id]||{});
    const [cx,cy]=DailyCompose.point(m,posePoint(id));
    shiftDraft(d,id,x-cx,y-cy);
  }
}
function groupBox(id){
  const boxes=[...DailySpace.family(spaceModel.graph,id)].filter(key=>spaceModel.lookup.has(key))
    .map(key=>DailySpace.bounds(current,object(current,key)));
  const min=axis=>Math.min(...boxes.map(b=>b[axis]));
  const l=min("x"),t=min("y"),r=Math.max(...boxes.map(b=>b.x+b.w)),b=Math.max(...boxes.map(b=>b.y+b.h));
  return {w:r-l,h:b-t,cx:(r+l)/2,cy:(b+t)/2};
}
function placeGroup(d,id,tx,ty,tw,th){
  const [x,y,w,h]=frame(d),group=groupBox(id);
  if(!group.w||!group.h)return;
  const v=d.edits[id]||{},old=v.scale||100;
  const scale=clamp(Math.round(old*Math.min(tw*w/group.w,th*h/group.h)),10,300);
  const k=scale/old,pt=v.px===undefined?posePoint(id):[v.px,v.py];
  const basis=placementMatrix(id,d.frame.kind).multiply(DailyCompose.matrix(object(base,id),v));
  const [cx,cy]=DailyCompose.point(basis,pt);
  if(!poseChange(d,id,{scale}))throw Error("无法调整大小");
  const targetX=x+w*tx,targetY=y+h*ty;
  const dx=targetX-(cx+(group.cx-cx)*k);
  // A support point or authored pivot keeps its height on the surface.
  const dy=object(base,id).dataset.support||petAnchor(id)?0:targetY-(cy+(group.cy-cy)*k);
  shiftDraft(d,id,dx,dy);
}
function genericPlans(){
  const root=object(base,selected),other=object(base,posePeer);
  const bg=n=>n?.hasAttribute("data-scene")||n?.dataset.attachment==="backdrop";
  const large=n=>{
    const b=DailySpace.bounds(current,object(current,n.id));
    const [,,w,h]=frame(draft);
    return b.w>=w*.92&&b.h>=h*.92;
  };
  if(bg(root)||spaceModel.graph.has(selected))return [];
  const dual=other&&!isCat&&!book&&!spaceModel.graph.has(posePeer)&&!bg(other)&&!large(other)&&!large(root);
  const tight=draft.frame.kind==="avatar";
  const entries=dual?[
    ["左右呼应","两组并排，留出间隔",[.29,.51,.37,.61],[.72,.53,.36,.56]],
    ["主次错落","主物放大，参照物靠后",[.65,.58,.56,.72],[.21,.40,.26,.41]],
    ["左聚右疏","靠左成组，空出右边",[.23,.45,.37,.62],[.51,.71,.24,.34]]
  ]:[
    ["靠左","空出右侧",[.29,.53,.48,.72]],
    ["居中","集中看主体",[.5,.5,.79,.82]],
    ["靠右","空出左侧",[.71,.5,.48,.72]]
  ];
  return entries.map(([title,tip,a,b])=>{
    const d=clone(draft);
    const inset=([x,y,w,h])=>tight?[.5+(x-.5)*.8,.5+(y-.5)*.8,w*.75,h*.75]:[x,y,w,h];
    placeGroup(d,selected,...inset(a));
    if(b)placeGroup(d,posePeer,...inset(b));
    return {title,tip,d};
  });
}
function getAlbumPlans(){
  if(canStageCoast())return DailyCompose.coastPlans;
  if(draft.frame.kind!=="source"||draft.frame.zoom!==100)return null;
  const id=isCat?"layer-cat":book==="water"?"winter-pet":book==="paper"?"paper-pet":null;
  const options=DailyCompose.albumPlans[id];
  return options&&options[0][2].every(([key])=>spaceModel.lookup.has(key)&&!spaceModel.graph.has(key))?options:null;
}
function makePlans(){
  const options=getAlbumPlans();
  if(!options)return genericPlans();
  return options.map(([title,tip,steps])=>{
    const d=clone(draft);albumPlan(d,steps);
    // Reopening the gallery should give four distinct choices, even after
    // switching medium. Compare poses rather than serialised edit histories.
    const original=[];
    let matches=true;
    for(const [name] of steps){
      const id=coastal?"layer-"+name:name,node=object(base,id);
      const a=DailyCompose.matrix(node,draft.edits[id]||{}),b=DailyCompose.matrix(node,d.edits[id]||{});
      if(["a","b","c","d","e","f"].some(k=>Math.abs(a[k]-b[k])>.0001))matches=false;
      const pivot=DailyCompose.point(DailyCompose.matrix(node,{}),posePoint(id));
      original.push(name==="straw"?[name,0]:[name,...pivot,100]);
    }
    if(!matches)return {title,tip,d};
    const reset=clone(draft);albumPlan(reset,original);
    return {title:"原始摆法",tip:"保留画风，恢复起初的位置和大小",d:reset};
  });
}
function applyPlan(d){
  if($("planProof").open)$("planProof").close();
  if(!d||same(d,draft))return;
  change(()=>{draft=clone(d);deformFor="";panning=showBounds=false;});
}
function planButton({title,tip,d},full){
  const button=el("button"),img=el("img"),caption=el("span");
  button.title=tip;img.alt="";
  if(full){
    displayPicture(img,d);
    caption.append(el("b",title),el("small",tip));
  }else{
    img.src=URL.createObjectURL(thumbnail(renderCopy(d)));
    img.classList.toggle("circle",d.frame.kind==="avatar");
    caption.textContent=title;
  }
  button.append(img,caption);
  button.onclick=()=>applyPlan(d);
  return button;
}
function clearStrip(){
  clearTimeout(planTimer);
  for(const img of $("planStrip").querySelectorAll("img[src]"))URL.revokeObjectURL(img.src);
  $("planStrip").replaceChildren();plans=[];planKey=null;
}
function syncPlans(){
  if(!composing||!active()||!spaceModel)return;
  const key=json([sourceHash,selected,posePeer,draft]);
  if(key===planKey)return;
  clearTimeout(planTimer);planKey=key;
  for(const btn of $("planStrip").children)btn.disabled=true;
  $("comparePlans").disabled=true;
  const update=()=>{
    if(!composing||!spaceModel||key!==planKey)return;
    if(moving){planTimer=setTimeout(update,140);return;}
    clearStrip();planKey=key;
    try{
      plans=makePlans();
      $("planStrip").replaceChildren(...plans.map(p=>planButton(p,false)));
      $("comparePlans").disabled=!plans.length;
      $("planHint").textContent=plans.length
        ?canStageCoast()?"一起调整茶杯、柠檬和帆船，杯底对准桌面。":getAlbumPlans()?"调整朝向与远近，注意脚下的落点。":"点击试摆，可撤销。请检查边界与接触。"
        :"选一个独立物件试摆，跟随物件可以单独微调。";
    }catch{$("planHint").textContent="当前物件无法自动试摆，仍可直接调整。";}
  };
  if(pending||moving)planTimer=setTimeout(update,170);else update();
}
$("comparePlans").onclick=()=>{
  if(locked||viewing||!plans.length)return;
  finish();
  const choices=[{title:"当前构图",tip:"保留现在的摆放",d:draft},...plans];
  $("planSheet").replaceChildren(...choices.map(p=>planButton(p,true)));
  $("planProof").showModal();
};
function poseReport(id){
  const v=draft.edits[id]||{},node=object(current,id);
  const [px,py]=v.px===undefined?posePoint(id):[v.px,v.py];
  const m=current.getScreenCTM().inverse().multiply(node.getScreenCTM());
  return {scalePct:v.scale||100,angleDeg:v.angle||0,widthPct:v.widthPct||100,leanDeg:v.lean||0,
    mirror:!!v.flip,pivot:[px,py],anchor:DailyCompose.point(m,[px,py]).map(round),
    worldMatrix:[m.a,m.b,m.c,m.d,m.e,m.f].map(round)};
}
function pairReport(){
  const s=spaceModel,id=owningId(selected),a=s.lookup.get(id)?.value,b=s.lookup.get(posePeer)?.value;
  if(!a||!b||id===posePeer)return null;
  return {subject:id,reference:posePeer,heightRatio:a.bbox[3]/b.bbox[3],separation:DailyCompose.pair(s.sample,id,posePeer)};
}

function setFrame(kind){
  change(()=>{
    const [x1,y1,w1,h1]=frame(draft);
    const [x0,y0,w,h]=frameBox;
    const f=sourceFrame();f.kind=kind;
    if(kind==="avatar"&&book){
      const paper=book==="paper",pet=object(current,paper?"paper-pet":"winter-pet");
      const pos=new DOMPoint(paper?-80:-56,paper?-202:-357);
      let center=pos.matrixTransform(pet.getScreenCTM()).matrixTransform(current.getScreenCTM().inverse());
      const layout=draft.frame.kind==="card"&&cardMatrix(object(base,pet.id));
      if(layout)center=center.matrixTransform(layout.inverse());
      f.x=clamp((center.x-x0)/w,0,1);f.y=clamp((center.y-y0)/h,0,1);
      f.zoom=clamp(Math.round((paper?305:207)*100/(draft.edits[pet.id]?.scale||100)),100,400);
    }
    const focus=isCat?object(current,"cat-face"):null;
    if(kind==="avatar"&&focus){
      const b=focus.getBoundingClientRect();
      let center=new DOMPoint(b.x+b.width/2,b.y+b.height/2).matrixTransform(current.getScreenCTM().inverse());
      const layout=cardBox&&draft.frame.kind==="card"&&cardMatrix(object(base,"layer-cat"));
      if(layout)center=center.matrixTransform(layout.inverse());
      f.x=clamp((center.x-x0)/w,0,1);
      f.y=clamp((center.y-y0)/h,0,1);
      f.zoom=clamp(Math.round(100*Math.min(w,h)/320),100,400);
    }
    const graph=alignFrame(kind);
    draft.frame=f;
    // Keep each added caption at the same relative location across formats.
    const [x2,y2,w2,h2]=frame(draft);
    for(const note of draft.labels){
      if(graph.has(note.id))continue;
      const v=edits(draft,note.id);
      const x=x2+(note.x+(v.dx||0)-x1)*w2/w1-(v.dx||0);
      const y=y2+(note.y+(v.dy||0)-y1)*h2/h1-(v.dy||0);
      if(v.px!==undefined){v.px+=x-note.x;v.py+=y-note.y;}
      note.x=x;note.y=y;note.size*=Math.min(w2,h2)/Math.min(w1,h1);
    }
    panning=kind!=="source";
    showBounds=false;
  });
}
function makeScenes(){
  $("scenery").hidden=!scenes.length||scenes.length<2&&!book;
  $("addBackdrop").disabled=scenes.some(isLocked);
  $("places").replaceChildren();
  if(scenes.length===1)return;
  for(const scene of scenes){
    const thumb=base.cloneNode(true);
    for(const layer of layers)if(layer.id!==scene.id)object(thumb,layer.id).remove();
    object(thumb,scene.id).setAttribute("display","inline");
    if(isCat&&!scene.dataset.attachment)thumb.setAttribute("viewBox","0 0 600 435");
    thumb.setAttribute("preserveAspectRatio","xMidYMid slice");
    thumb.setAttribute("width","180");thumb.setAttribute("height","124");
    const img=el("img");img.src=freshUrl(thumbnail(thumb));img.alt="";
    const btn=el("button");btn.dataset.scene=scene.id;btn.append(img,label(scene));
    btn.disabled=scenes.some(isLocked);
    btn.onclick=()=>change(()=>{
      for(const layer of scenes){
        const v=edits(draft,layer.id);
        if((layer.id===scene.id)===(layer.getAttribute("display")!=="none"))delete v.display;
        else v.display=layer.id===scene.id?"inline":"none";
        if(!Object.keys(v).length)delete draft.edits[layer.id];
      }
      if(isCat&&!session?.can_write){
        if(scene.id==="layer-snow"){draft.light="night";draft.intensity=55;}
        else if(scene.id==="layer-canal"){draft.light="glow";draft.intensity=68;}
        else {delete draft.light;delete draft.intensity;}
      }
      panning=false;showBounds=false;
    });
    $("places").append(btn);
  }
}
function buildShelf(){
  const row=$("versions");
  for(const img of row.querySelectorAll("img"))URL.revokeObjectURL(img.src);
  row.replaceChildren();
  [empty,...kept].forEach((d,i)=>{
    const button=el("button");
    button.dataset.index=i?String(i-1):"original";
    button.title=i?"继续编辑第 "+i+" 版":"从原作重新开始，可撤销";
    const pic=el("img");
    pic.src=URL.createObjectURL(thumbnail(renderCopy(d)));pic.alt="";
    if(d.frame.kind==="avatar")pic.style.clipPath="circle(39%)";
    button.append(pic,i?"第 "+i+" 版":"原作");
    button.onclick=()=>{
      // The strip recalls editable versions. Only the toolbar offers a temporary peek.
      const resume=!i&&!same(draft,empty)&&!kept.some(v=>same(v,draft));
      if(resume&&kept.length<24)kept.push(clone(draft));
      viewing=false;
      change(()=>{draft=clone(d);panning=false;showBounds=false;});
      if(resume){
        buildShelf();
        message(kept.some(v=>same(v,past.at(-1)))?"刚才的试画已留在下方，可随时切回。":"可点撤销回到刚才的版本。");
      }
    };
    row.append(button);
  });
  syncActions();
}
$("keep").onclick=()=>{
  finish();
  if(kept.length>=24)return message("这份画稿已留 24 版，请先保存画稿，再开新作。");
  kept.push(clone(draft));remember();buildShelf();$("versions").scrollLeft=$("versions").scrollWidth;
  message("已留一版，可继续修改。");
};
function tweak(id,key,value){
  const v=edits(draft,id);
  if((key==="angle"||key==="scale")&&v.px===undefined) {
    const node=active(),box=node.getBBox();
    const hint=node.firstElementChild?.matches("image")&&node.dataset.bbox?.trim().split(/[ ,]+/).map(Number);
    const raster=hint?.length===4&&hint.every(Number.isFinite)&&hint[2]>0&&hint[3]>0;
    v.px=raster?hint[0]+hint[2]/2:box.x+box.width/2;
    v.py=raster?hint[1]+hint[3]/2:box.y+box.height/2;
  }
  v[key]=value;
  const source=object(base,id);
  if(source){
    if(key==="scale"&&value===100||key==="angle"&&value===0||key==="text"&&value===source.textContent||value===source.getAttribute(key))delete v[key];
    if(!DailyCompose.hasPose(v)){delete v.px;delete v.py;}
    if(!Object.keys(v).length)delete draft.edits[id];
  }
}
function paintWith(color,live=false){
  const key=paintKey(active());
  if(key)change(()=>{tweak(selected,key,color);showBounds=false;},live);
}
for(const [name,color] of dyes){
  const button=el("button");
  button.setAttribute("aria-label",name);button.title=name;button.dataset.dye=color;
  button.style.setProperty("--dye",color);button.onclick=()=>paintWith(color);
  $("colors").insertBefore(button,$("custom"));
}
$("color").oninput=e=>paintWith(e.target.value,true);
$("caption").oninput=e=>change(()=>tweak(selected,"text",e.target.value),true);

$("zoom").oninput=e=>change(()=>{draft.frame.zoom=+e.target.value;panning=true;},true);
for(const id of ["color","caption","zoom"]) {
  $(id).onchange=finish;$(id).onblur=finish;
}
$("addText").onclick=()=>{
  if(draft.labels.length>=80)return message("最多可添加 80 处文字。");
  change(()=>{
    const [x,y,w,h]=frame(draft);
    let id;
    do{id="note-"+crypto.randomUUID();}while(object(current,id));
    draft.labels.push({id,x:x+w*(book&&draft.frame.kind!=="card"?.61:.5),y:y+h*.16,size:Math.min(w*.08,h*.09)*(book?.72:1)});
    if(book&&!draft.typeface)draft.typeface="serif";
    $("explain").open=false;
    const dark=book==="water"||draft.light==="night"||scenes.some(n=>n.dataset.scene==="snow"&&visibleNode(object(current,n.id)));
    draft.edits[id]={text:"写一句话",fill:dark?"#fff4db":"#273b36"};
    selected=id;showBounds=true;panning=false;
  });
  $("caption").focus({preventScroll:true});$("caption").select();
  if($("caption").getBoundingClientRect().bottom>window.innerHeight)$("caption").scrollIntoView({block:"center"});
};
$("removeText").onclick=()=>change(()=>{
  DailySpace.unlink(draft,selected);
  draft.labels=draft.labels.filter(item=>item.id!==selected);delete draft.edits[selected];
});
$("removeSticker").onclick=()=>change(()=>{DailySpace.unlink(draft,selected);delete draft.edits[selected];DailyMatter.set(draft,selected,DailyMatter.stock);});
$("reset").onclick=()=>change(()=>{
  if(object(base,selected)){
    const prev=draft.edits[selected];
    if(active()&&DailyCompose.hasPose(prev||{})&&object(base,selected).parentNode===base&&!poseChange(draft,selected,zeroPose))return;
    if(prev?.dx||prev?.dy)tiedMove(selected,clone(draft),-(prev.dx||0),-(prev.dy||0));
    const display=prev?.display;
    if(display)draft.edits[selected]={display};else delete draft.edits[selected];
    if(prev?.carry)edits(draft,selected).carry=prev.carry;
  }else draft.edits[selected]={text:draft.edits[selected].text,fill:"#273b36"};
});
$("target").onchange=e=>choose(e.target.value);
$("compare").onclick=showOriginal;
$("undo").onclick=()=>undo(false);$("redo").onclick=()=>undo(true);
$("pan").onclick=()=>{panning=true;sync();};
$("move").onclick=()=>{panning=false;sync();};
$("res").onchange=syncActions;
for(const b of $("frames").children)b.onclick=()=>setFrame(b.dataset.frame);
new ResizeObserver(fit).observe($("stage"));


function point(e,matrix){
  return new DOMPoint(e.clientX,e.clientY).matrixTransform(matrix);
}
function hitObject(e){
  let node=e.target;
  if(!(node instanceof SVGElement)||node===current)return null;
  if(node.matches("image")&&(bitmaps.size||node.matterSource)){
    for(const n of art.elementsFromPoint(e.clientX,e.clientY)){
      if(!(n instanceof SVGElement)||n===current)continue;
      if(!n.matches("image")){node=n;break;}
      if(n.dataset.attachment==="backdrop")return n;
      const img=n.matterSource||bitmaps.get(n.id);
      if(!img||n.closest('[display="none"]'))continue;
      const pos=point(e,n.getScreenCTM().inverse());
      const x=Math.floor((pos.x-n.x.baseVal.value)*img.width/n.width.baseVal.value);
      const y=Math.floor((pos.y-n.y.baseVal.value)*img.height/n.height.baseVal.value);
      if(x<0||y<0||x>=img.width||y>=img.height)continue;
      hit.clearRect(0,0,1,1);hit.drawImage(img,x,y,1,1,0,0,1,1);
      if(hit.getImageData(0,0,1,1).data[3]>0){
        if(book==="water"&&n.id==="calico")return object(current,"winter-pet");
        return n.closest('g[data-layer="true"]')||n;
      }
    }
    if(node.matches("image"))return null;
  }
  if(editions&&draft.medium&&node.closest("g[data-edition]"))return node.closest("g[data-edition]");
  if(composing||spatial||(!e.altKey&&base.querySelector("[data-follow]")&&!document.querySelector("aside").classList.contains("precise")))
    return object(current,owningId(node.id))||node;
  if(!e.altKey){
    if(book==="paper"&&node.closest("#paper-pet"))return node.closest("#scarf")||object(current,"paper-pet");
    if(book==="paper"&&node.closest("#paper-bird"))return object(current,"paper-bird");
    if(isCat&&node.closest("#layer-cat"))return node.closest("#scarf")||object(current,"layer-cat");
    if(active()?.matches("g")&&active().contains(node)&&showBounds)return active();
    node=node.closest("g[data-label-zh]:not([data-layer])")||node;
  }
  return node;
}
function moveBy(v,x,y) {
  v.dx=round(x);v.dy=round(y);
  if(v.dx===0)delete v.dx;
  if(v.dy===0)delete v.dy;
}
art.addEventListener("pointerdown",e=>{
  if(e.button!==0||!e.isPrimary||locked||moving)return;
  if(viewing){showOriginal();return;}
  finish();
  if(!panning){
    const node=hitObject(e);
    if(book&&!spatial&&node?.closest("[data-scene]")&&!document.querySelector("aside").classList.contains("precise")){
      showBounds=false;outline();return;
    }
    if(!node||!node.id||isLocked(node)){showBounds=false;outline();return;}
    choose(node.id,!composing);
    if(!active()||active().id!==node.id)return;
  }
  let matrix=(panning?current:active().parentNode).getScreenCTM().inverse();
  const layout=!panning&&draft.frame.kind==="card"&&cardBox&&cardMatrix(active());
  if(layout)matrix=layout.inverse().multiply(matrix);
  if(!Number.isFinite(matrix.a))return;
  const [left,top,w,h]=frame(draft);
  const v=draft.edits[selected];
  moving={id:e.pointerId,before:clone(draft),start:point(e,matrix),matrix,
    x:v?.dx||0,y:v?.dy||0,cx:left+w/2,cy:top+h/2,w,h};
  $("paper").setPointerCapture(e.pointerId);
  e.preventDefault();
});
$("paper").addEventListener("pointermove",e=>{
  if(!moving||moving.id!==e.pointerId)return;
  const m=moving,p=point(e,m.matrix);
  const dx=p.x-m.start.x,dy=p.y-m.start.y;
  if(!m.dragged&&Math.abs(dx)+Math.abs(dy)<.5)return;
  m.dragged=true;
  if(panning){
    const [x0,y0,w,h]=bounds(draft);
    draft.frame.x=clamp((m.cx-dx-x0)/w,m.w/(2*w),1-m.w/(2*w));
    draft.frame.y=clamp((m.cy-dy-y0)/h,m.h/(2*h),1-m.h/(2*h));
    current.setAttribute("viewBox",frame(draft).join(" "));
  }else{
    tiedMove(selected,m.before,dx,dy,true);
    const v=draft.edits[selected]||{};
    $("position").textContent="位移  "+Math.round(v.dx||0)+" , "+Math.round(v.dy||0);
  }
  outline();
});
function endMove(e){
  if(!moving||e.pointerId!==moving.id)return;
  const m=moving;moving=null;
  if(e.type==="pointercancel"){draft=m.before;refresh();return;}
  if(panning&&m.w===bounds(draft)[2]&&m.h===bounds(draft)[3])message("放大取景倍率后可拖动画面。");
  journal(m.before);sync();
}
for(const type of ["pointerup","pointercancel","lostpointercapture"])$("paper").addEventListener(type,endMove);
document.addEventListener("keydown",e=>{
  if(e.target.matches("input,select,textarea")||document.querySelector("dialog[open]")||moving||locked)return;
  if(e.key.toLowerCase()==="f"&&!e.ctrlKey&&!e.altKey&&!e.metaKey){$("focusView").click();return;}
  if(e.key==="Escape"){
    if(viewing)showOriginal();
    else {showBounds=false;panning=false;sync();}
  }
  if(e.ctrlKey||e.metaKey){
    if(e.key.toLowerCase()==="z"){e.preventDefault();undo(e.shiftKey);}
    if(e.key.toLowerCase()==="s"){e.preventDefault();$("pack").click();}
    return;
  }
  const dir={ArrowRight:[1,0],ArrowLeft:[-1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];
  if(!dir||viewing||!active()||panning)return;
  e.preventDefault();
  change(()=>{
    const step=e.shiftKey?10:1;
    tiedMove(selected,clone(draft),dir[0]*step,dir[1]*step);
    showBounds=true;
  });
});

function exported(png=false){
  const root=renderCopy(draft);
  // A standalone export has already incorporated this format's layout.
  root.removeAttribute("data-card-box");
  root.removeAttribute("data-season");
  for(const node of root.querySelectorAll("[data-follow],[data-follow-mode]")){
    node.removeAttribute("data-follow");node.removeAttribute("data-follow-mode");
  }
  for(const node of root.querySelectorAll("[data-card-matrix]"))node.removeAttribute("data-card-matrix");
  for(const node of root.querySelectorAll('[data-attachment][display="none"]'))node.remove();
  if(!png&&draft.frame.kind==="avatar"){
    const [x,y,w]=frame(draft);
    let id="avatar-mask";
    while(object(root,id))id+="-1";
    const clip=shape("clipPath",{id});
    clip.append(shape("circle",{cx:x+w/2,cy:y+w/2,r:w/2}));
    root.prepend(clip);root.setAttribute("clip-path","url(#"+id+")");
  }
  return root;
}
$("svgOut").onclick=safe(()=>{
  if(!base)return;
  download(svgBlob(exported()),".svg");
  message("已导出 SVG。再次编辑、保留所有版本请用「保存画稿」。");
});
$("export").onclick=safe(async()=>{
  if(!base)return;
  const [w,h]=frameSize(draft);
  check(w*h<=24000000&&Math.max(w,h)<=12000,"导出尺寸过大，请先降低倍率或改用较小的画幅。");
  const roundAvatar=draft.frame.kind==="avatar";
  const root=exported(true);
  root.setAttribute("width",w);root.setAttribute("height",h);
  const url=URL.createObjectURL(svgBlob(root));
  const button=$("export");
  const oldName=fileName,smooth=!pixelArt;
  exporting=true;
  $("exportName").textContent="导出中…";button.disabled=true;
  try{
    const image=new Image();image.src=url;
    await image.decode();
    const canvas=document.createElement("canvas");
    canvas.width=w;canvas.height=h;
    // Keep export rasterization on the CPU regardless of the preview's GPU load.
    const ctx=canvas.getContext("2d",{willReadFrequently:true});
    ctx.imageSmoothingEnabled=smooth;
    if(roundAvatar){ctx.beginPath();ctx.arc(w/2,h/2,w/2,0,2*Math.PI);ctx.clip();}
    ctx.drawImage(image,0,0,w,h);
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,"image/png"));
    check(blob,"导出失败，请尝试较小倍率。");
    download(blob,"-"+w+"x"+h+".png",oldName);
    message("已导出 "+w+" × "+h+" PNG");
  }finally{
    URL.revokeObjectURL(url);
    exporting=false;$("exportName").textContent="导出 PNG";button.disabled=viewing;
  }
});
$("pack").onclick=safe(()=>{
  if(!base)return;
  finish();
  const doc={format,title:fileName,source:src,pixelArt,draft,kept};
  download(new Blob([json(doc)],{type:"application/json"}),".draw.json");
  message("画稿包含原图和保留的版本，可用「打开」继续编辑。");
});
async function install(text,name,{bundle=null,server=null,pixel=false,fresh=false}={}){
  const parsed=openSVG(text);
  DailySpace.validate(parsed,empty);
  let collection=DailyMedia.embedded(parsed),sea=false;
  if(parsed.dataset.focus==="layer-glass"){
    const clean=collection?parsed.cloneNode(true):parsed;
    if(collection)for(const n of clean.querySelectorAll("defs[data-daily-medium]"))n.remove();
    const reference=await readPlate("terrace");
    sea=text===reference||DailyMedia.matches(clean,openSVG(reference));
    if(!collection&&sea)collection=DailyCoast;
  }
  const hash=await digest(text);
  const key="daily-v1:"+(server?"project:":"file:")+hash;
  const {x,y,width,height}=parsed.viewBox.baseVal;
  const nextBitmaps=new Map();
  for(const node of parsed.querySelectorAll("image")){
    const img=new Image();img.src=node.getAttribute("href")||node.getAttributeNS("http://www.w3.org/1999/xlink","href");
    await img.decode();
    check(img.naturalWidth*img.naturalHeight<=48000000,"单张照片请控制在 4800 万像素以内。");
    nextBitmaps.set(node.id,img);
  }
  const saved=src&&sourceHash===hash&&!bundle?{draft,kept}:bundle;
  let memory=saved;
  if(!memory)try{memory=JSON.parse(localStorage.getItem(key));}catch{}
  if(memory){
    try{
      check(Array.isArray(memory.kept)&&memory.kept.length<=24);
      for(const d of [memory.draft,...memory.kept])validateDraft(d,parsed,collection);
    }catch(e){if(saved)throw e;memory=null;}
  }
  // Reconstruct treatments before replacing the live project. A broken
  // stored layer must leave the open document and its undo history intact.
  // During startup the paper is still display:none. Measure the isolated
  // SVG outside it so getBBox() also works when restoring a local draft.
  const nextSurfaces=DailyMatter.create(parsed,document.body);
  if(memory)for(const d of [memory.draft,...memory.kept]){
    if(!d.matter)continue;
    for(const id of Object.keys(d.matter))await nextSurfaces.prepare(id);
    nextSurfaces.apply(parsed.cloneNode(true),d);
  }
  finish();remember();
  hydrating=true;surfaces=nextSurfaces;
  $("info").hidden=true;
  for(const url of urls)URL.revokeObjectURL(url);
  urls=[];
  bitmaps=nextBitmaps;
  base=parsed;src=text;sourceHash=hash;cachedKey=key;session=server;pixelArt=pixel;
  clearStrip();posePeer=deformFor="";coastal=sea;
  editions=collection;
  cancelLetters();readPicks();
  book=DailyArt.kind(base);
  fileName=String(name||"我的画").slice(0,120);
  frameBox=[x,y,width,height];
  const view=base.dataset.cardBox?.trim().split(/ +/).map(Number);
  cardBox=view?.length===4&&view.every(n=>number(n,-1e6,1e6))&&view[2]>0&&view[3]>0?view:null;
  layers=[...base.children].filter(n=>n.matches("g,"+vectorTags));
  scenes=layers.filter(n=>n.hasAttribute("data-scene"));
  isCat=!!(object(base,"scarf")&&object(base,"cat-face")&&object(base,"layer-cat"));
  selected=book==="water"?"winter-pet":isCat||book==="paper"?"scarf":object(base,"boat-cabin")?"boat-cabin":layers.find(n=>!isLocked(n))?.id;
  draft=clone(memory?.draft||empty);kept=clone(memory?.kept||[]);
  const focus=base.dataset.focus;
  if(focus&&layers.some(n=>n.id===focus&&!isLocked(n)))selected=focus;
  if(bundle&&draft.labels.length)selected=draft.labels.at(-1).id;
  if(fresh){
    if(!same(draft,empty)&&!kept.some(d=>same(d,draft))&&kept.length<24)kept.push(draft);
    draft=blank();
  }
  past=[];future=[];pending=null;viewing=panning=showBounds=false;
  $("title").textContent=fileName;
  $("title").title=fileName;
  document.title=fileName+" · 日常画室";
  $("empty").hidden=true;
  $("paper").hidden=false;
  $("status").textContent=bundle?"画稿已打开":memory?"已恢复本机草稿":server?"工程副本":"原作已保留";
  $("res").value="1";
  panel(false);makeScenes();makeLooks();makeMedia();refresh();buildShelf();
  hydrating=false;
  if(draft.medium)panel("media");else if(focus&&selected===focus)panel("pieces");
  if(bundle||fresh)remember();
}
async function readPicture(file){
  check(file.size<=20*1024*1024,"请选择 20 MB 以内的图片。");
  check(["image/png","image/jpeg","image/webp"].includes(file.type),"支持 PNG、JPEG、WebP、静态 SVG 和 .draw.json。");
  const encoded=await new Promise((ok,no)=>{
    const reader=new FileReader();
    reader.onload=()=>ok(reader.result);reader.onerror=()=>no(reader.error);reader.readAsDataURL(file);
  });
  const image=new Image();image.src=encoded;await image.decode();
  const w=image.naturalWidth,h=image.naturalHeight;
  check(w*h<=48000000,"单张照片请控制在 4800 万像素以内。");
  return {w,h,encoded};
}
async function incoming(file){
  if(!file)return;
  check(file.size<=34*1024*1024,"请选择不超过 34 MB 的画稿或图片。");
  const name=file.name.replace(/\.[^.]+$/,"");
  if(/\.json$/i.test(file.name)){
    const data=JSON.parse(await file.text());
    check(data?.format===format,"请选择日常画室保存的 .draw.json 画稿。");
    await install(data.source,data.title,{bundle:data,pixel:!!data.pixelArt});return;
  }
  if(/\.svg$/i.test(file.name)){await install(await file.text(),name);return;}
  const {w,h,encoded}=await readPicture(file);
  const root=shape("svg",{viewBox:"0 0 "+w+" "+h,width:w,height:h});
  root.append(shape("image",{id:"photo",href:encoded,width:w,height:h,"data-label-zh":"照片"}));
  await install(serial(root),name);
}
async function attachPicture(file,kind){
  const {w,h,encoded}=await readPicture(file);
  const root=base.cloneNode(true),backdrop=kind==="backdrop";
  const id="image-"+crypto.randomUUID();
  const count=root.querySelectorAll('[data-attachment="'+kind+'"]').length;
  const title=(backdrop?"照片":"贴图")+(count+1);
  const [x,y,width,height]=backdrop?frameBox:frame(draft);
  const k=Math.min(width/w,height/h)*.62;
  const image=shape("image",{id,href:encoded,"data-label-zh":title,"data-attachment":kind,display:"none",
    x:backdrop?x:x+width*.38-w*k/2,y:backdrop?y:y+height*.4-h*k/2,
    width:backdrop?width:w*k,height:backdrop?height:h*k,preserveAspectRatio:backdrop?"xMidYMid slice":"none"});
  const next=clone(draft);
  if(backdrop){
    image.dataset.scene=id;
    root.insertBefore(image,root.querySelector("[data-scene]"));
    for(const layer of scenes){
      const v=edits(next,layer.id);
      if(layer.getAttribute("display")==="none")delete v.display;
      else v.display="none";
      if(!Object.keys(v).length)delete next.edits[layer.id];
    }
  }else root.append(image);
  next.edits[id]={display:"inline"};
  const history=[...past,draft].slice(-70),prior=selected;
  await install(serial(root),fileName,{bundle:{draft:next,kept},pixel:pixelArt});
  past=history;
  choose(backdrop?prior:id,!backdrop);
  message("已加入画稿副本。请用「保存画稿」保留原图和贴图。");
}
$("addSticker").onclick=()=>{ $("attachment").dataset.kind="sticker";$("attachment").click(); };
$("addBackdrop").onclick=()=>{ $("attachment").dataset.kind="backdrop";$("attachment").click(); };
$("attachment").onchange=safe(async e=>{
  const file=e.target.files[0],kind=e.target.dataset.kind;e.target.value="";
  if(file)await exclusive(()=>attachPicture(file,kind));
});
const icons={
  shuffle:"M3 6h2q3 0 7 6t7 6h2m-4-4 4 4-4 4M3 18h2q2 0 4-3m6-6q2-3 4-3h2m-4-4 4 4-4 4",
  book:"M3 5q4-2 9 1 5-3 9-1v14q-5-2-9 1-5-3-9-1ZM12 6v14",
  down:"m6 9 6 6 6-6",
  folder:"M3 18V5a1 1 0 011-1h5l2 3h8a1 1 0 011 1v3M3 19h16l3-9H6Z",
  save:"M5 3h12l4 4v13H3V3ZM8 3v6h8V3M8 20v-7h8v7",
  export:"M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5",
  undo:"M8 5 3 10l5 5M4 10h10q7 0 7 8",
  redo:"m16 5 5 5-5 5m4-5H10q-7 0-7 8",
  pointer:"M4 3l16 8-7 2-3 7Z",crop:"M6 2v16h16M2 6h16v16",
  focus:"M3 9V4h6m6 0h6v5M3 15v5h6m6 0h6v-5",
  plus:"M5 12h14M12 5v14",close:"M5 5l14 14M5 19 19 5",
  compare:"M12 2v20M9 5H3v14h6m6 0h6V5h-6",
  art:"M12 3C2 3-1 16 8 20q7 3 6-2c-1-4 7 0 7-6q0-9-9-9ZM8 10h.5M12 7.5h.5M16 10h.5M7 14h.5",
  compose:"M4 4h16v16H4ZM9 4v16M4 14h16",
  mirror:"M12 3v18M8 6L2 18h6ZM16 6l6 12h-6Z",
  brush:"m9 12 9-9q2-2 3 1l-8 11m-4-3q-4 0-4 5 0 2-3 3 7 3 11-5ZM9 12l4 3",
  stack:"m3 7 9-4 9 4-9 4Zm0 5 9 4 9-4M3 17l9 4 9-4",
  tune:"M4 6h6m4 0h6M4 12h2m4 0h10M4 18h10m4 0h2M10 4v4m-4 2v4m8 2v4",
  image:"M3 4h18v16H3ZM4 17l5-6 4 4 2-2 5 5M15 8h1",
  type:"M5 8V4h14v4M12 4v16M8 20h8"
};
for(const icon of document.querySelectorAll("[data-icon]")){
  const svg=shape("svg",{viewBox:"0 0 24 24",fill:"none",stroke:"currentColor","stroke-width":"1.7","stroke-linecap":"round","stroke-linejoin":"round","aria-hidden":"true"});
  svg.append(shape("path",{d:icons[icon.dataset.icon]}));icon.append(svg);
}
function panel(mode){
  const precise=mode===true,styling=mode==="media";
  composing=mode==="compose";
  $("composePanel").hidden=!composing;
  $("composeTab").setAttribute("aria-pressed",String(composing));
  document.querySelector("aside").classList.toggle("composing",composing);
  if(!composing){clearStrip();$("guide").hidden=true;}
  $("mediumPanel").hidden=!styling;
  $("mediaTab").setAttribute("aria-pressed",String(styling));
  document.querySelector("aside").classList.toggle("styling",styling);
  if(styling&&!hydrating)showMedia(displayDraft(),true);
  spatial=mode==="pieces";
  $("spacePanel").hidden=!spatial;
  $("pieces").setAttribute("aria-pressed",String(spatial));
  document.querySelector("aside").classList.toggle("spatial",spatial);
  document.querySelector("aside").classList.toggle("precise",precise);
  $("detailEdit").setAttribute("aria-pressed",String(precise));
  $("easy").setAttribute("aria-pressed",String(!precise&&!spatial&&!styling&&!composing));
  if(!hydrating&&current){
    if(composing){
      const activeId=owningId(selected),items=plainItems(draft).filter(n=>DailySpace.movable(n)&&object(base,n.id)&&!n.dataset.decoration);
      const choice=items.find(n=>n.id===activeId&&!n.hasAttribute("data-scene"))||items.find(n=>n.id===base.dataset.focus)
        ||items.find(n=>!n.hasAttribute("data-scene"))||items[0];
      choose(choice?.id||activeId,false);
    }else if(spatial)choose(owningId(selected));else syncSpace(displayDraft());
  }
  document.querySelector("aside").scrollTop=0;
}
$("composeTab").onclick=()=>panel("compose");

// The material dialog stages a single layer. Applying is one undo step.
const matterDesk=$("matterDesk");
let matterId="",swatch,materialSerial=0,previewDelay,matterPlaying=false;
function matterRows(){
  return plainItems(draft).filter(n=>DailySpace.orderable(n)&&object(base,n.id)&&n.dataset.decoration!=="true"
    &&!["paper-fibres","snowfall","layer-paper"].includes(n.id)&&n.dataset.attachment!=="backdrop");
}
function matterControls(){
  const p=swatch,surface=p.kind!=="original";
  for(const b of $("matterChoices").children)b.setAttribute("aria-pressed",String(b.dataset.surface===p.kind));
  for(const b of matterDesk.querySelectorAll("[data-melt]")){
    b.disabled=!surface;b.setAttribute("aria-pressed",String(surface&&+b.dataset.melt===p.melt));
  }
  $("melt").disabled=!surface;
  $("textureMix").disabled=!surface;
  $("textureMix").value=p.detail;$("textureVal").textContent=surface?p.detail+"%":"—";
  $("playMatter").disabled=!surface;
  $("playMatter").setAttribute("aria-pressed",String(matterPlaying));
  $("playMatter").textContent=matterPlaying?"停在这里":"▷ 试看融化";
  for(const k of ["melt","twist","bulge"]){
    $(k).value=p[k];$(k+"Val").textContent=p[k]+(k==="twist"?"°":"%");
  }
  $("clearWarp").disabled=!p.twist&&!p.bulge;
  $("removeMatter").disabled=DailyMatter.empty(p);
  const part=object(base,matterId);
  const flat=part.matches("image")&&part.dataset.attachment!=="sticker";
  $("matterTip").textContent=flat?"整张照片按一个轮廓处理。单独换材质，建议使用透明贴图或分层图。"
    :surface?"保留纹理能显出原层明暗。融化朝物件自身下方延伸，邻层和投影请单独检查。":"鼓起向左调为内收。选银、冰或金可调融化程度。形变以原层为底。";
}
function showMatter(quick=false,compare=false,play=false){
  const serial=++materialSerial,id=matterId,p={...swatch};
  matterPlaying=play;
  clearTimeout(previewDelay);
  matterControls();
  $("matterCompare").setAttribute("aria-pressed",String(compare));
  $("matterCompare").textContent=compare?"看效果":"看原层";
  matterDesk.dataset.state="loading";$("useMatter").disabled=true;
  const draw=async()=>{
    try{
      const d=clone(draft);
      DailyMatter.set(d,id,compare?DailyMatter.stock:p);
      if(!compare&&!DailyMatter.empty(p))await surfaces.prepare(id);
      if(serial!==materialSerial||!matterDesk.open)return;
      const root=renderCopy(d,false,quick?id:null),img=$("matterImg");
      const url=URL.createObjectURL(svgBlob(root));
      if(img.src.startsWith("blob:"))URL.revokeObjectURL(img.src);
      img.src=url;img.classList.toggle("circle",d.frame.kind==="avatar");
      await img.decode();
      if(serial!==materialSerial||!matterDesk.open)return;
      const description=[DailyMatter.labels[p.kind],p.melt&&"融化 "+p.melt+"%",p.twist&&"旋扭 "+p.twist+"°",p.bulge&&(p.bulge>0?"鼓起 ":"内收 ")+Math.abs(p.bulge)+"%"];
      $("matterSummary").textContent=compare?"原层 · 未应用材质":description.filter(Boolean).join(" · ");
      $("useMatter").disabled=compare||quick;matterDesk.dataset.state=quick?"preview":"ready";
      if(play){
        previewDelay=setTimeout(()=>{
          if(!matterDesk.open||serial!==materialSerial)return;
          swatch.melt=Math.min(100,p.melt+3);
          showMatter(swatch.melt<100,false,swatch.melt<100);
        },45);
      }else if(quick)previewDelay=setTimeout(()=>showMatter(),210);
    }catch(e){
      if(serial!==materialSerial)return;
      matterPlaying=false;matterControls();
      matterDesk.dataset.state="error";$("matterSummary").textContent=e.message||"暂时无法渲染这个图层。";
    }
  };
  if(quick)previewDelay=setTimeout(draw,0);else void draw();
}
function editMatter(id,example=false){
  matterId=id;$("matterObject").value=id;
  swatch={...DailyMatter.stock,...(draft.matter?.[id]||(example?{kind:"silver",melt:42,detail:0}:{}))};
  $("matterSummary").textContent="正在准备图层…";showMatter();
}
function openMatter(example=false){
  if(!base||viewing||locked||moving||matterDesk.open)return;
  finish();
  const rows=matterRows();
  if(!rows.length)return message("请先选择可编辑物件或添加透明贴图。");
  const id=owningId(selected);
  $("matterObject").replaceChildren(...rows.map(n=>new Option(pieceName(n,draft),n.id)));
  const first=rows.find(n=>n.id===id)||rows.find(n=>n.id===base.dataset.focus)||rows[0];
  matterDesk.showModal();matterDesk.scrollTop=0;
  editMatter(first.id,example||first.id==="star-form");
}
$("matterObject").onchange=e=>editMatter(e.target.value);
$("matterTab").onclick=()=>openMatter();
$("warpLink").onclick=()=>openMatter();
$("matterCompare").onclick=()=>showMatter(false,$("matterCompare").getAttribute("aria-pressed")!=="true");
$("playMatter").onclick=()=>{
  if(matterPlaying){showMatter();return;}
  swatch.melt=0;showMatter(true,false,true);
};
for(const b of $("matterChoices").children)b.onclick=()=>{
  swatch.kind=b.dataset.surface;if(swatch.kind==="original")swatch.melt=0;showMatter();
};
for(const b of matterDesk.querySelectorAll("[data-melt]"))b.onclick=()=>{swatch.melt=+b.dataset.melt;showMatter();};
for(const prop of ["melt","twist","bulge"]){
  $(prop).oninput=e=>{swatch[prop]=+e.target.value;showMatter(true);};
  $(prop).onchange=()=>showMatter();
}
$("textureMix").oninput=e=>{swatch.detail=+e.target.value;showMatter(true);};
$("textureMix").onchange=()=>showMatter();
$("clearWarp").onclick=()=>{swatch.twist=swatch.bulge=0;showMatter();};
$("removeMatter").onclick=()=>{swatch={...DailyMatter.stock};showMatter();};
matterDesk.addEventListener("close",()=>{++materialSerial;matterPlaying=false;clearTimeout(previewDelay);});
$("useMatter").onclick=()=>{
  const id=matterId;
  matterDesk.close();
  change(()=>{selected=id;DailyMatter.set(draft,id,swatch);showBounds=panning=false;});
  panel("compose");
};
$("mediaTab").onclick=()=>panel("media");
$("pieces").onclick=()=>panel("pieces");
$("detailEdit").onclick=()=>panel(true);
$("easy").onclick=()=>panel(false);
let mediumTimer,mediumKey;
function applyMedium(key){
  if($("mediaProof").open)$("mediaProof").close();
  change(()=>{
    if(editions&&selected)selected=owningId(selected);
    if(key==="original")delete draft.medium;else draft.medium=key;
    panning=showBounds=false;
  });
}
function makeMedia(){
  clearTimeout(mediumTimer);mediumKey=null;
  for(const container of [$("mediaChoices"),$("mediaSheet")]){
    for(const img of container.querySelectorAll("img[src]"))URL.revokeObjectURL(img.src);
    container.replaceChildren();
    for(const key of DailyMedia.choices(editions)){
      const btn=el("button"),img=el("img");
      btn.dataset.medium=key;
      img.alt="";
      btn.append(img,el("span",DailyMedia.name(key)));
      if(container.id==="mediaSheet"){
        const meter=el("small");
        btn.append(meter);
        img.onload=()=>{
          if(!img.hasAttribute("src"))return;
          try{
            const stats=DailyMedia.measure(img,img.classList.contains("circle"));
            meter.textContent=stats?"暗部 "+stats.dark.toFixed(1)+"% · 强边 "+stats.edges.toFixed(1)+"%":"可见区域不足";
          }catch{meter.textContent="暂时无法量取";}
        };
      }
      btn.onclick=()=>applyMedium(key);
      container.append(btn);
    }
  }
}
function showMedia(d,immediate=false){
  if($("mediumPanel").hidden)return;
  const currentKey=d.medium||"original";
  $("mediumTitle").textContent=editions?"逐层重绘":"通用画风";
  $("mediumNote").textContent=DailyMedia.note(currentKey,editions===DailyCoast);
  const keep=editions?[...DailyMedia.preserved(base,d)].map(id=>label(object(base,id))):[];
  $("mediumSource").textContent=keep.length?"保留已细调的原画细节层　"+keep.join("、")
    :editions?"切换时保留物件位置、前后顺序与联动。":"按画面明暗和边缘处理。画册《海风柠檬茶》还有逐层重绘。";
  for(const btn of $("mediaChoices").children)btn.setAttribute("aria-pressed",String(btn.dataset.medium===currentKey));
  const key=json({...d,medium:undefined});
  if(mediumKey===key)return;
  clearTimeout(mediumTimer);
  const update=()=>{
    mediumKey=key;
    for(const btn of $("mediaChoices").children){
      const img=btn.querySelector("img");
      if(img.src)URL.revokeObjectURL(img.src);
      img.src=URL.createObjectURL(thumbnail(renderCopy({...d,medium:btn.dataset.medium})));
      img.classList.toggle("circle",d.frame.kind==="avatar");
    }
  };
  if(immediate)update();else mediumTimer=setTimeout(update,160);
}
// Compute a single crop against the live drawing. The four renders must
// sample the same area even if the silhouette changes between editions.
function detailBox(d){
  const [x,y,w,h]=frame(d),k=Math.min(w/1.5,h)*.39,bw=1.5*k;
  const subject=editions&&base.dataset.focus?object(current,base.dataset.focus):active();
  let cx=x+w/2,cy=y+h/2;
  if(subject&&visibleNode(subject)){
    const b=DailySpace.bounds(current,subject);
    cx=b.cx;cy=editions&&subject.id==="layer-glass"?b.y+b.h*.20:b.cy;
  }
  return [clamp(cx-bw/2,x,x+w-bw),clamp(cy-k/2,y,y+h-k),bw,k];
}
function showMediaProof(){
  const detail=$("detailProof").getAttribute("aria-pressed")==="true";
  const box=detail?detailBox(draft):null;
  for(const btn of $("mediaSheet").children){
    const img=btn.querySelector("img"),medium=btn.dataset.medium;
    btn.setAttribute("aria-pressed",String(medium===(draft.medium||"original")));
    btn.querySelector("small").textContent="测量中…";
    const root=renderCopy({...draft,medium});
    if(box){
      root.setAttribute("viewBox",box.join(" "));
    }
    const {width,height}=root.viewBox.baseVal,scale=960/Math.max(width,height);
    root.setAttribute("width",Math.max(1,Math.round(width*scale)));
    root.setAttribute("height",Math.max(1,Math.round(height*scale)));
    if(img.src)URL.revokeObjectURL(img.src);
    img.src=URL.createObjectURL(svgBlob(root));
    img.classList.toggle("circle",!detail&&draft.frame.kind==="avatar");
  }
}
$("compareMedia").onclick=()=>{
  if(!base||locked||viewing)return;
  finish();
  for(const id of ["monoProof","detailProof"])$(id).setAttribute("aria-pressed","false");
  $("mediaSheet").classList.remove("mono");
  showMediaProof();
  $("mediaProof").showModal();
};
$("monoProof").onclick=()=>{
  $("monoProof").setAttribute("aria-pressed",String($("mediaSheet").classList.toggle("mono")));
};
$("detailProof").onclick=()=>{
  $("detailProof").setAttribute("aria-pressed",String($("detailProof").getAttribute("aria-pressed")!=="true"));
  showMediaProof();
};
let lookTimer,lookKey;
function showLooks(d,immediate=false){
  const sample={...d,light:"plain",intensity:100};
  const key=json(sample);
  if(!immediate&&key===lookKey)return;
  lookKey=key;clearTimeout(lookTimer);
  const draw=()=>{
    for(const button of $("looks").children){
      const img=button.querySelector("img"),light=button.dataset.light;
      if(img.src)URL.revokeObjectURL(img.src);
      img.src=URL.createObjectURL(thumbnail(renderCopy({...sample,light})));
    }
  };
  if(immediate)draw();else lookTimer=setTimeout(draw,180);
}
function makeLooks(){
  for(const img of $("looks").querySelectorAll("img"))URL.revokeObjectURL(img.src);
  $("looks").replaceChildren();
  for(const [value,{label}] of Object.entries(DailyArt.styles)){
    const button=el("button"),img=el("img");
    button.dataset.light=value;
    img.alt="";
    button.append(img,el("span",label));
    button.onclick=()=>change(()=>{
      delete draft.intensity;
      if(value==="plain")delete draft.light;else draft.light=value;
      showBounds=false;
    });
    $("looks").append(button);
  }
  showLooks(draft,true);
}
for(const [name,value] of DailyArt.wool){
  const button=el("button");
  button.style.setProperty("--dye",value);button.dataset.wool=value;
  button.setAttribute("aria-label",name+"色围巾");button.title=name;
  button.onclick=()=>change(()=>{
    if(value===DailyArt.wool[0][1])delete draft.wool;else draft.wool=value;
    selected="winter-pet";showBounds=false;panning=false;
  });
  $("wools").append(button);
}
for(const button of $("snowKinds").children)button.onclick=()=>change(()=>{
  if(button.dataset.snow==="soft")delete draft.snow;else draft.snow=button.dataset.snow;
  showBounds=false;
});
$("tracks").onchange=()=>change(()=>{
  if($("tracks").checked)delete draft.trail;else draft.trail=false;
});
$("intensity").oninput=e=>change(()=>{draft.intensity=+e.target.value;},true);
$("intensity").onchange=finish;$("intensity").onblur=finish;
for(const btn of $("fonts").children)btn.onclick=()=>change(()=>{draft.typeface=btn.dataset.font;});
function syncAlbum(d){
  showLooks(d);
  showMedia(d);
  document.querySelector("aside").classList.toggle("winter",!!book);
  $("season").hidden=!book;$("yarn").hidden=book!=="water";
  $("strength").hidden=!d.light||d.light==="plain";
  $("intensity").value=d.intensity??100;
  $("percent").textContent=$("intensity").value+"%";
  $("lightName").textContent=d.medium?DailyMedia.name(d.medium):book==="water"?"水彩":book==="paper"?"剪纸":pixelArt?"像素画":"";
  $("tracks").checked=d.trail!==false;
  const wool=d.wool||DailyArt.wool[0][1];
  $("woolName").textContent=DailyArt.wool.find(w=>w[1]===wool)[0];
  for(const [group,key,active] of [["looks","light",d.light||"plain"],["snowKinds","snow",d.snow||"soft"],["wools","wool",wool],["fonts","font",d.typeface||"sans"]]){
    for(const btn of $(group).children)btn.setAttribute("aria-pressed",String(btn.dataset[key]===active));
  }
  $("sideBySide").disabled=same(draft,empty)&&!kept.length;
}
async function readPlate(key) {
  if(key==="star")return DailyMatter.plate();
  const data=document.body.dataset;
  const names={winter:"first-snow.svg",print:"paper.svg"};
  let source;
  if(data[key]){
    const decoded=atob(data[key]);
    source=new TextDecoder().decode(Uint8Array.from(decoded,c=>c.charCodeAt(0)));
  }else{
    const url=key==="sample"||key==="terrace"?"/api/daily/"+key:"winter/"+names[key];
    const r=await fetch(url);check(r.ok,"找不到这份作品。");
    source=await r.text();
  }
  if(key==="winter"){
    for(const name of ["valley","kitten"]){
      let uri=data[name]&&"data:image/png;base64,"+data[name];
      if(!uri){
        const r=await fetch("winter/"+name+".png");check(r.ok,"水彩素材未安装。");
        uri=(await readPicture(await r.blob())).encoded;
      }
      source=source.replace('href="'+name+'.png"','href="'+uri+'"');
    }
  }
  return source;
}
async function openBook(key){
  const button=$("books").querySelector('[data-book="'+key+'"]');
  await install(await readPlate(key),button.querySelector("b").textContent);
}
for(const button of $("books").children){
  button.onclick=safe(async()=>{
    $("library").close();
    await replaceWork(()=>openBook(button.dataset.book));
    if(button.dataset.book==="star"&&base?.dataset.focus==="star-form")openMatter(true);
  });
}
$("openOther").onclick=()=>{$("library").close();$("file").click();};
$("album").onclick=$("browse").onclick=safe(async()=>{
  $("library").showModal();
  for(const button of $("books").children){
    const img=button.querySelector("img");
    if(img.getAttribute("src"))continue;
    const plate=openSVG(await readPlate(button.dataset.book));
    DailyArt.finish(plate,empty,DailyArt.kind(plate));
    img.src=URL.createObjectURL(svgBlob(plate));
  }
});
function displayPicture(img,d){
  if(img.src.startsWith("blob:"))URL.revokeObjectURL(img.src);
  img.src=URL.createObjectURL(svgBlob(renderCopy(d)));
  img.classList.toggle("circle",d.frame.kind==="avatar");
}
for(const dialog of document.querySelectorAll(".showcase,#lightbox")){
  dialog.querySelector(".dismiss").onclick=()=>dialog.close();
  dialog.addEventListener("close",()=>{
    if(dialog.id!=="library")for(const img of dialog.querySelectorAll("img")){
      URL.revokeObjectURL(img.src);img.removeAttribute("src");
    }
  });
  dialog.addEventListener("click",e=>{if(e.target===dialog||dialog.id==="lightbox")dialog.close();});
}
$("focusView").onclick=()=>{
  if(!base||locked)return;
  displayPicture($("lightbox").querySelector("img"),displayDraft());
  $("lightbox").showModal();
};
// Pair choices stay local to the source hash. No captions, image data or vote history enter the shared draft.
let proofList=[],pickKey="",picks=[],pickSaved=true;
const proofSelectors=[$("leftVersion"),$("rightVersion")];
const proofButtons=[...$("decisions").children];
const useButtons=[...$("proofs").querySelectorAll(".take")];
const proofIndex=i=>Number(proofSelectors[i].value);
const proofLabels={source:"原图",avatar:"头像",card:"卡片",cover:"封面"};
const bands=["上方","中间","下方"];
function proofInfo(d){
  const result={light:d.light||"plain",frame:d.frame.kind,medium:d.medium||"original"};
  if(d.labels.length===1){
    const [note]=d.labels,v=d.edits[note.id];
    if(!v?.text?.trim()||v.angle||v.display==="none")return result;
    const [,y,,h]=frame(d);
    const baseline=note.y+(v.dy||0)+(note.y-(v.py||0))*((v.scale||100)/100-1);
    const f=(baseline-y)/h;
    if(f>=0&&f<=1)result.band=bands[Math.min(2,Math.floor(3*f))];
  }
  return result;
}
// Count a preference by attribute only when that attribute was isolated in the pair.
function recordPair(first,second,vote){
  const a=proofInfo(first),b=proofInfo(second);
  let factor="";
  if(a.medium!==b.medium){
    const other=({medium,...rest})=>rest;
    if(same(other(first),other(second)))factor="medium";
  }else if(a.light!==b.light){
    const withoutLight=({light,intensity,...rest})=>rest;
    if(same(withoutLight(first),withoutLight(second)))factor="light";
  }else if(a.band&&b.band&&a.band!==b.band){
    const withoutMove=d=>{
      const copy=clone(d),v=copy.edits[d.labels[0].id];
      delete v.dx;delete v.dy;
      return copy;
    };
    if(same(withoutMove(first),withoutMove(second)))factor="band";
  }
  return {a,b,vote,factor};
}
const summaryName=d=>[d.band,d.medium&&d.medium!=="original"&&DailyMedia.name(d.medium),DailyArt.styles[d.light].label,proofLabels[d.frame]].filter(Boolean).join(" · ");
function readPicks(){
  pickKey="daily-picks-v1:"+sourceHash;
  picks=[];pickSaved=true;
  const valid=d=>d&&Object.hasOwn(DailyArt.styles,d.light)&&Object.hasOwn(proofLabels,d.frame)
    &&(d.medium===undefined||DailyMedia.choices(editions).includes(d.medium))
    &&(d.band===undefined||bands.includes(d.band));
  try{
    const values=JSON.parse(localStorage.getItem(pickKey)||"[]");
    if(Array.isArray(values))picks=values.filter(p=>p&&valid(p.a)&&valid(p.b)&&["","medium","light","band"].includes(p.factor)&&["a","b","both","none"].includes(p.vote)).slice(-50);
  }catch{pickSaved=false;}
}
function updatePicks(){
  try{
    if(picks.length)localStorage.setItem(pickKey,json(picks));else localStorage.removeItem(pickKey);
    pickSaved=true;
  }catch{pickSaved=false;}
  showPicks();
}
function showPicks(){
  $("pickCount").textContent="("+picks.length+")";
  $("clearPicks").disabled=$("undoPick").disabled=!picks.length;
  const wins=picks.filter(p=>p.vote==="a"||p.vote==="b");
  const tally=(factor,title,choices)=>{
    const pairs=wins.filter(p=>p.factor===factor);
    return pairs.length?"仅改变"+title+"时，"+choices.map(([k,label])=>
      label+" "+pairs.filter(p=>p[p.vote][factor]===k).length+" 次").join("、")+"。":"";
  };
  const both=picks.filter(p=>p.vote==="both").length;
  $("pickSummary").textContent=picks.length
    ?"单选 "+wins.length+" 次，都喜欢 "+both+" 次，都不选 "+(picks.length-both-wins.length)+" 次。"
      +tally("band","文字位置",bands.map(name=>[name,name]))
      +tally("medium","画风",DailyMedia.choices(editions).map(k=>[k,DailyMedia.name(k)]))
      +tally("light","光色",Object.entries(DailyArt.styles).map(([key,v])=>[key,v.label]))
    :"还没有选稿记录。";
  $("recentPicks").replaceChildren(...picks.slice(-4).reverse().map(p=>{
    const result=p.vote==="both"?"都喜欢":p.vote==="none"?"都不选":"选 "+p.vote.toUpperCase();
    return el("li","A "+summaryName(p.a)+"　B "+summaryName(p.b)+"　"+result);
  }));
}
function blindMode(on){
  $("reviewChanges").hidden=on;
  $("blind").setAttribute("aria-pressed",String(on));
  $("blind").lastChild.textContent=on?"揭晓":"盲选";
  $("proofs").classList.toggle("blind",on);
  for(const s of proofSelectors)s.hidden=on;
  if(on)$("pickHistory").open=false;
  $("pickHistory").hidden=on;
  for(const btn of useButtons)btn.hidden=on;
}
function syncProof(){
  const a=proofIndex(0),b=proofIndex(1);
  const equal=same(proofList[a],proofList[b]);
  $("proof").classList.toggle("cards",[a,b].every(i=>proofList[i].frame.kind==="card"));
  for(const btn of proofButtons){btn.disabled=equal;btn.setAttribute("aria-pressed","false");}
  $("blind").disabled=equal;
  $("reviewChanges").disabled=equal;
  for(const [i,btn] of useButtons.entries()){
    const active=same(proofList[proofIndex(i)],draft);
    btn.disabled=active;btn.textContent=active?"当前画面":"用这版继续画";
  }
  $("pickStatus").textContent=equal?"请选择两幅不同的画稿":$("proofs").classList.contains("blind")?"已随机排列，选择后揭晓版本":"选择只记在本机，不改变画面";
}
function updateProof(i){
  const s=proofSelectors[i];displayPicture(s.nextElementSibling,proofList[proofIndex(i)]);
}
// Measure detached copies of the chosen versions. Do not apply a version or move history.
async function reviewFrame(d,name,alive,peers){
  const scene=renderCopy(d),view=frame(d),avatar=d.frame.kind==="avatar";
  const holder=document.createElement("div");
  holder.style.cssText="position:fixed;left:0;top:0;width:1px;height:1px;overflow:hidden;opacity:0;pointer-events:none";
  holder.attachShadow({mode:"open"}).append(scene);
  document.body.append(holder);
  try{
    const k=Math.min(1,1024/Math.max(view[2],view[3]));
    const w=Math.max(1,Math.round(view[2]*k)),h=Math.max(1,Math.round(view[3]*k));
    const rendered=await DailyLayout.raster(scene.cloneNode(true),w,h);
    if(!alive())return;
    if(avatar){
      rendered.globalCompositeOperation="destination-in";rendered.beginPath();
      rendered.ellipse(w/2,h/2,w/2,h/2,0,0,Math.PI*2);rendered.fill();
    }
    const items=plainItems(d,scene).reverse().map((n,i)=>{
      const orig=object(base,n.id);
      return {id:n.id,name:pieceName(n,d),frontRank:i+1,locked:!DailySpace.movable(n),decoration:isDecoration(n),
        matter:d.matter?.[n.id]||null,effectivePose:orig?DailyCompose.effective(orig,d.edits[n.id]||{},placementMatrix(n.id,d.frame.kind)):null};
    });
    const stack=await DailySpace.inspectAll(scene,items,view,avatar,alive,(row,m)=>row.measurement=m);
    if(!alive())return;
    const pair=stack&&DailyCompose.pair(stack,...peers);
    return {name,url:rendered.canvas,map:{objects:items,viewBox:view},pair};
  }finally{holder.remove()}
}
$("reviewChanges").onclick=async()=>{
  const versions=proofList;
  const alive=()=>versions===proofList&&$("proof").open;
  const ui=$("reviewChanges"),left=versions[proofIndex(0)],right=versions[proofIndex(1)];
  if(!alive()||!left||!right||$("proofs").classList.contains("blind"))return;
  const name=i=>proofSelectors[i].selectedOptions[0].textContent;
  const subject=owningId(selected)||base.dataset.focus;
  const peers=[subject,posePeer];
  const buttons=[ui,$("blind"),...proofSelectors,...useButtons,...proofButtons];
  const prior=buttons.map(n=>n.disabled);buttons.forEach(n=>n.disabled=true);
  ui.textContent="测量中…";
  try{
    const a=await reviewFrame(left,name(0),alive,peers);if(!alive())return;
    const b=await reviewFrame(right,name(1),alive,peers);if(!alive())return;
    const rows=[];
    if(a.pair&&b.pair){
      const pairNames=peers.map(id=>a.map.objects.find(n=>n.id===id)?.name).join("、");
      const add=(key,label,help)=>rows.push({key,label,help:pairNames+"。"+help,unit:"%",a:100*a.pair[key],b:100*b.pair[key]});
      if(Number.isFinite(a.pair.gap)&&Number.isFinite(b.pair.gap))add("gap","轮廓间距占画宽","画内轮廓最近的距离与画宽之比。");
      if(Number.isFinite(a.pair.overlap)&&Number.isFinite(b.pair.overlap))add("overlap","轮廓交叠","两层交叠面积占后层画内轮廓的比例。");
    }
    const layer=[...a.map.objects,...b.map.objects].find(o=>o.id===subject&&!o.decoration)?.id;
    DailyReview.open([{tab:"画室选稿",title:"比较两版画稿",brief:"在「观察范围」里按图层框选重点，在「逐项变化」里核对遮挡和比例。比较不会更动画稿。",
      source:"日常画室选稿。物件按同一 ID 对照。图层透明度和前后遮挡取自画室的轮廓采样，极细线条和透明物件可能有误差。图层不同或缺测时不补零。",
      a,b,layer,rows,regions:[],question:"能否说出画面主体？"}],true);
  }catch(error){if(alive())$("pickStatus").textContent="未完成测量，当前画稿未改变。"+error.message}
  finally{ui.textContent="看变化";buttons.forEach((n,i)=>n.disabled=prior[i]);if(!alive()&&$("proof").open)syncProof()}
};
$("blind").onclick=()=>{
  const on=$("blind").getAttribute("aria-pressed")!=="true";
  if(on&&Math.random()<.5){
    const [a,b]=proofSelectors;
    [a.value,b.value]=[b.value,a.value];
  }
  blindMode(on);
  if(on){updateProof(0);updateProof(1);}
  syncProof();
};
for(const btn of proofButtons)btn.onclick=()=>{
  if(btn.disabled||!$("proof").open)return;
  const vote=btn.dataset.pick;
  picks.push(recordPair(proofList[proofIndex(0)],proofList[proofIndex(1)],vote));picks=picks.slice(-50);
  blindMode(false);syncProof();updatePicks();
  for(const b of proofButtons){b.disabled=true;b.setAttribute("aria-pressed",String(b===btn));}
  $("pickStatus").textContent=(pickSaved?"本机已记录":"浏览器未能保存，仅本次有效")+" · "+btn.textContent+"，可换一组或继续编辑";
};
$("undoPick").onclick=()=>{
  picks.pop();updatePicks();syncProof();
  $("pickStatus").textContent=pickSaved?"已撤回上次选择":"本次已撤回，未能更新本机记录";
};
$("clearPicks").onclick=safe(async()=>{
  if(!await confirmChange("清空本作选稿记录","只清除本浏览器中这幅作品的选择。画稿和版本不变。"))return;
  picks=[];updatePicks();syncProof();
  $("pickStatus").textContent=pickSaved?"本作选稿记录已清空":"未能清除本机记录";
});
for(const [i,btn] of useButtons.entries())btn.onclick=()=>{
  const index=proofIndex(i),desired=proofList[index];
  if(!desired||same(desired,draft))return;
  const resume=!same(draft,empty)&&!kept.some(k=>same(k,draft));
  if(resume&&kept.length>=24){
    $("pickStatus").textContent="已留满 24 版。请先保存画稿，再从底部选回版本。";return;
  }
  if(resume)kept.push(clone(draft));
  $("proof").close();viewing=false;
  change(()=>{draft=clone(desired);panning=showBounds=false;});
  if(resume){buildShelf();remember();message("原来的试画已留在下方。");}
};
$("proof").addEventListener("close",()=>{proofList=[];});
$("sideBySide").onclick=safe(async()=>{
  finish();
  proofList=[empty,...kept,draft];
  const last=proofList.length-1;
  const closest=proofList.findLastIndex((d,i)=>i<last&&!same(d,draft));
  for(const [i,select] of proofSelectors.entries()){
    select.replaceChildren(...proofList.map((d,j)=>new Option(
      (j===0?"原作":j===last?"当前":("第 "+j+" 版"))+" · "+summaryName(proofInfo(d)),String(j))));
    select.value=String(i?last:Math.max(0,closest));
    select.onchange=()=>{updateProof(i);syncProof();};
    updateProof(i);
  }
  $("pickHistory").open=false;blindMode(false);syncProof();showPicks();
  $("proof").showModal();
});
function confirmChange(title,text) {
  const dialog=$("check");
  $("checkTitle").textContent=title;$("detail").textContent=text;
  dialog.returnValue="cancel";
  return new Promise(resolve=>{
    dialog.addEventListener("close",()=>resolve(dialog.returnValue==="ok"),{once:true});
    dialog.showModal();
  });
}
async function replaceWork(fn) {
  if(locked)return;
  if(base&&(!same(draft,empty)||kept.length)&&
    !await confirmChange("切换作品","下载「保存画稿」可以保留原图和版本。确认切换当前作品吗？"))return;
  await exclusive(fn);
}
async function exclusive(fn) {
  if(locked)return;
  locked=true;
  const surface=document.querySelector("main");
  surface.inert=true;document.querySelector("header").inert=true;
  try{await fn();}finally{locked=false;surface.inert=false;document.querySelector("header").inert=false;}
}
$("open").onclick=()=>$("file").click();
$("file").onchange=safe(async e=>{
  const file=e.target.files[0];e.target.value="";
  if(file)await replaceWork(()=>incoming(file));
});

$("project").onclick=safe(()=>replaceWork(loadProject));
document.addEventListener("dragover",e=>{e.preventDefault();$("stage").classList.add("drop");});
document.addEventListener("dragleave",e=>{if(!e.relatedTarget)$("stage").classList.remove("drop");});
document.addEventListener("drop",safe(async e=>{
  e.preventDefault();$("stage").classList.remove("drop");
  const file=e.dataTransfer.files[0];
  if(file)await replaceWork(()=>incoming(file));
}));
document.addEventListener("paste",safe(async e=>{
  if(e.target.matches("input,textarea")||document.querySelector("dialog[open]"))return;
  const file=e.clipboardData.files[0];
  if(file){e.preventDefault();await replaceWork(()=>incoming(file));}
}));
window.addEventListener("pagehide",remember);


async function api(path,payload){
  let init={cache:"no-store"};
  if(payload){
    const token=await (await fetch("/api/session",init)).json();
    init={method:"POST",headers:{"Content-Type":"application/json",[token.header]:token.token},body:json(payload)};
  }
  const response=await fetch(path,init);
  check(response.headers.get("content-type")?.includes("application/json"),"请通过叠绘本地服务打开工程。");
  const result=await response.json();
  if(!result.ok&&/revision/i.test(result.error))throw new Error("工程已在别处更改。请先保存当前画稿，再刷新读取新版本。");
  check(response.ok&&result.ok,result.error||"无法连接工程。");
  return result;
}
async function loadProject(fresh=false){
  const doc=await api("/api/daily");
  await install(doc.svg,doc.title,{server:doc,pixel:doc.pixel_art,fresh});
}
function plan(){
  const operations=[],objects=[],layersUsed=new Set();
  for(const [id,v] of Object.entries(draft.edits)){
    const node=object(base,id);
    if(!node)continue;
    const layer=node.closest('g[data-layer="true"],g[inkscape\\:groupmode="layer"]');
    check(layer&&layer.id,"只有带图层标识的 SVG 才能写回。");
    const attrs=translateAttrs(id,v);
    if(Object.keys(attrs).length)operations.push({action:"set-attributes",target_id:id,attributes:attrs});
    if(v.text!==undefined)operations.push({action:"set-text",target_id:id,text:v.text});
    objects.push(id);layersUsed.add(layer.id);
  }
  check(operations.length,"没有需要写回的对象。");
  return {base_revision:session.revision,selection:{mode:"layer",layer_ids:[...layersUsed],object_ids:objects},operations};
}
$("apply").onclick=safe(()=>exclusive(async()=>{
  finish();
  const body=plan();
  await api("/api/daily/apply",{...body,dry_run:true});
  const labels=body.selection.object_ids.map(id=>label(object(base,id)));
  const other=draft.hero!==undefined||draft.matter||draft.motion||draft.follow||draft.stack||draft.medium||draft.light||draft.labels.length||kept.length||!same(draft.frame,sourceFrame());
  const note=other?"\n写回后重新打开工程。材质、局部形变、跟随、图层顺序、画风、光色、取景、新增文字和收藏版本将另外下载为画稿。":"";
  if(!await confirmChange("写回工程",labels.join("、")+"\n将修改以上对象，修改前自动保留可恢复的版本。"+note))return;
  if(other)$("pack").click();
  await api("/api/daily/apply",{...body,dry_run:false});
  await loadProject(true);
  message("已写回工程，旧版已保留。");
}));
$("previous").onclick=safe(()=>exclusive(async()=>{
  if(!await confirmChange("恢复工程上一版","将先为现版保留快照，再恢复上一次保存的工程。试画只存于本机。"))return;
  await api("/api/undo",{snapshot_id:session.previous,base_revision:session.revision});
  await loadProject(true);message("已恢复工程上一版。");
}));
async function boot(){
  $("paper").hidden=true;
  try {
    const startMedia=!linked&&location.hash==="#styles",startCompose=!linked&&location.hash==="#compose";
    const startMatter=!linked&&location.hash==="#melt";
    await exclusive(linked?loadProject:()=>openBook(startMatter?"star":startMedia||startCompose?"terrace":"winter"));
    if(startMatter)openMatter(true);
    if(startCompose){panel("compose");$("comparePlans").click();}
    if(startMedia){panel("media");$("compareMedia").click();}
  }catch(error){
    $("empty").hidden=false;$("status").textContent="请打开图片或画稿";
    message(error.message);
  }
}
void boot();
})();
