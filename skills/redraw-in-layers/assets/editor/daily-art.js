// Presentation changes only touch copies. All coordinates of the two book plates are in 1536 x 1024 space.
const DailyArt = (() => {
"use strict";
const NS="http://www.w3.org/2000/svg";
function add(parent,name,attrs={}) {
  const node=document.createElementNS(NS,name);
  for(const [k,v] of Object.entries(attrs))node.setAttribute(k,String(v));
  parent.append(node);
  return node;
}
const styles = {
  plain: {label:"原色"},
  glow: {
    label:"晚霞",
    field:[1.03,.09,.06,0,.045, .01,.88,.05,0,.015, -.10,.02,.8,0,.067],
    pet:[1.03,.08,.02,0,.022, .06,.84,.02,0,.016, -.055,.01,.78,0,.052]
  },
  night: {
    label:"月夜",
    field:[.26,.087,.034,0,.005, .01,.39,.12,0,.018, .04,.10,.58,0,.09],
    pet:[.52,.085,.014,0,.018, .038,.57,.083,0,.013, .01,.08,.71,0,.075]
  }
};
const wool = [
  ["石榴","#c1253d"],["金茶","#c98924"],["松针","#197768"],["靛蓝","#355582"],["葡萄","#77426d"],["奶油","#ebe0be"]
];
const I = [1,0,0,0,0,0,1,0,0,0,0,0,1,0,0];
function matrix(values,factor) {
  return [...values.map((v,i)=>+(I[i]+factor*(v-I[i])).toFixed(4)),0,0,0,1,0].join(" ");
}
function kind(root) {
  const has=(...ids)=>ids.every(id=>root.getElementById(id));
  if(root.dataset.season==="first-snow" && has("winter-pet","calico","winter-land","winter-scarf","wool-pigment","snow-trail","snowfall","window-glow","first-flake","paw-shadow"))return "water";
  if(root.dataset.season==="winter-print"&&has("paper-pet","snow-trail","snowfall","paper-bird"))return "paper";
  return "";
}
function isValid(d){
  return (d.light===undefined||typeof d.light==="string"&&Object.hasOwn(styles,d.light))
    && (d.intensity===undefined||Number.isInteger(d.intensity)&&d.intensity>=0&&d.intensity<=100)
    && (d.snow===undefined||["off","soft","heavy"].includes(d.snow))
    && (d.trail===undefined||typeof d.trail==="boolean")
    && (d.wool===undefined||wool.some(w=>w[1]===d.wool))
    && (d.typeface===undefined||["serif","sans","kai"].includes(d.typeface));
}
function light(root,d,book) {
  if(!d.light||d.light==="plain"||d.intensity===0)return;
  const preset=styles[d.light], amount=(d.intensity??100)/100;
  const defs=add(root,"defs");
  function grade(role,values) {
    let id="lr-grade-"+role;
    while(root.getElementById(id))id+="-x";
    const filter=add(defs,"filter",{id,"color-interpolation-filters":"sRGB",x:"-5%",y:"-5%",width:"110%",height:"110%"});
    add(filter,"feColorMatrix",{type:"matrix",values:matrix(values,amount)});
    return "url(#"+id+")";
  }
  const field=grade("land",preset.field), pet=grade("pet",preset.pet);
  const nodes=[...root.children].filter(n=>n.matches("path,rect,image,g,circle,line,ellipse,polygon,polyline,text,use"));
  // Group consecutive layers so that multiply and screen continue to blend within the artwork.
  let group;
  for(const layer of nodes){
    const id=layer.id;
    if(id.startsWith("note-")){group=null;continue;}
    // Keep the snow crystal bright and the contact shadow on the ground.
    if(book==="water"&&id==="winter-pet"&&root.getElementById("kitten-portrait")){
      root.getElementById("kitten-portrait").setAttribute("filter",pet);
      group=null;continue;
    }
    if(["window-glow","snowfall","paper-fibres"].includes(id)){group=null;continue;}
    const filter=["winter-pet","paper-pet","layer-cat","paper-bird"].includes(id)||layer.dataset.attachment==="sticker"?pet:field;
    if(!group||group.getAttribute("filter")!==filter){
      group=add(root,"g",{filter});root.insertBefore(group,layer);
    }
    group.append(layer);
  }
  if(book==="water"){
    const glow=root.getElementById("window-glow");
    const view=add(glow,"g",{opacity:amount*(d.light==="night"?1:.44)});
    for(const [cx,cy,rx,ry] of [[353,493,23,26],[367,430,11,18],[240,513,11,16],[303,497,7,14]]){
      add(view,"ellipse",{cx,cy,rx,ry,fill:"url(#snow-light)"});
    }
    if(d.light==="night"){
      const aura=add(glow,"g",{opacity:amount});
      add(aura,"ellipse",{cx:354,cy:533,rx:115,ry:16,fill:"url(#snow-light)",opacity:".63"});
      const portrait=root.getElementById("kitten-portrait");
      if(portrait&&glow.getAttribute("display")!=="none"){
        // A warm edge on the nose, cheek and raised paw faces the lit windows.
        const mask=add(defs,"mask",{id:"snow-rim","mask-type":"alpha",maskUnits:"userSpaceOnUse",x:0,y:0,width:1254,height:1254});
        add(mask,"use",{href:"#calico"});
        const rim=add(portrait,"g",{mask:"url(#snow-rim)",opacity:.57*amount,"pointer-events":"none",style:"mix-blend-mode:screen"});
        add(rim,"ellipse",{cx:253,cy:286,rx:223,ry:268,fill:"url(#snow-light)"});
        add(rim,"ellipse",{cx:135,cy:522,rx:150,ry:128,fill:"url(#snow-light)"});
      }
    }
    const shadow=root.getElementById("paw-shadow");
    shadow.setAttribute("opacity",d.light==="night"?1-.3*amount:1);
    shadow.firstElementChild?.setAttribute("transform",d.light==="glow"?"translate(45 -1) skewX(-16) scale(1.3 1)":"translate(-43 2) scale(.93 1.1)");
  }
}
function colorWool(root,value){
  const patch=root.getElementById("winter-scarf");
  patch.setAttribute("display",!value||value===wool[0][1]?"none":"inline");
  if(!value||value===wool[0][1])return;
  // A spatial mask confines the dye. The knit highlights remain neutral.
  const rgb=value.slice(1).match(/../g).map(c=>parseInt(c,16));
  const rows=rgb.flatMap(c=>{const ratio=(c-31)/155;return [ratio,1-ratio,0,0,0];});
  root.getElementById("wool-pigment").setAttribute("values",[...rows,0,0,0,1,0].join(" "));
}
function flakes(root,d,book) {
  const group=root.getElementById("snowfall");
  group.replaceChildren();
  if(book==="water")root.getElementById("first-flake").setAttribute("display",d.snow==="off"?"none":"inline");
  if(d.snow==="off")return;
  let seed=407;
  const rand=()=>((seed=seed*16807%2147483647)-1)/2147483646;
  const n=(d.snow==="heavy"?445:125)*(book==="paper"?.60:1);
  for(let i=0;i<n;i++){
    const x=rand()*1536,y=rand()*1010,s=rand();
    const front=s>.954&&book==="water";
    const r=front?9+rand()*12:.9+3*rand()**2;
    if(y>850 && !front || x>873&&x<1100&&y>352&&y<560&&s>.7)continue;
    add(group,"ellipse",{cx:x.toFixed(1),cy:y.toFixed(1),rx:r.toFixed(2),ry:(r*(.8+.4*rand())).toFixed(2),fill:front?"url(#powder)":"#fffdf0",opacity:(front?.22+.2*rand():.4+.58*rand()).toFixed(2)});
  }
}
function mapped(node,x,y) {
  let point=new DOMPoint(x,y);
  const list=node.transform.baseVal;
  for(let i=list.numberOfItems-1;i>=0;i--)point=point.matrixTransform(list.getItem(i).matrix);
  return point;
}
function trail(root,d,book) {
  const group=root.getElementById("snow-trail");
  if(!group)return;
  group.replaceChildren();
  const paper=book==="paper",subject=root.getElementById(paper?"paper-pet":"winter-pet");
  const land=root.getElementById("winter-land");
  if(!paper){
    const transform=land.getAttribute("transform"),glow=root.getElementById("window-glow");
    if(transform)glow.setAttribute("transform",transform);else glow.removeAttribute("transform");
  }
  if(d.trail===false)return;
  if(!subject)return;
  const end=mapped(subject,paper?136:-156,-8);
  const {x:x0,y:y0}=paper?{x:1554,y:1004}:mapped(land,391,589);
  const count=Math.min(20,Math.max(4,Math.round(Math.hypot(end.x-x0,end.y-y0)/(paper?65:44))));
  const point=t=>[x0+(end.x-x0)*t+(paper?-25:42)*Math.sin(Math.PI*2*t), y0+(end.y-y0)*t+(paper?16:-11)*Math.sin(2*Math.PI*t)];
  for(let i=0;i<count;i++){
    const t=paper?i/count:Math.pow((i+1)/count,1.41);
    const [x,y]=point(t),[u,v]=point(t+.004);
    const size=paper?1.7-.81*t:.27+t*.81;
    const angle=90+Math.atan2(v-y,u-x)*180/Math.PI;
    const side=i%2?1:-1;
    add(group,"use",{href:"#paw-dent",opacity:(paper?.57:.36)+.16*t,
      transform:"translate("+x.toFixed(2)+" "+(y+side*7*size).toFixed(2)+") scale("+size.toFixed(2)+" "+(.57*size).toFixed(2)+") rotate("+(angle+side*10).toFixed(2)+")"});
  }
}
function finish(root,d,book,beforeLight) {
  if(book){
    if(book==="water"){
      colorWool(root,d.wool);
      root.getElementById("window-glow").setAttribute("display",root.getElementById("winter-land").getAttribute("display")==="none"?"none":"inline");
    }
    trail(root,d,book);
    flakes(root,d,book);
  }
  beforeLight?.();
  light(root,d,book);
}
return {styles,wool,kind,isValid,finish,trail};
})();
