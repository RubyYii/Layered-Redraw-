// Layer-local, non-destructive effects. Store only parameters in .draw.json.
// The mask always comes from the original layer, not a previous preview.
const DailyMatter=(()=>{
"use strict";
const stock={kind:"original",melt:0,twist:0,bulge:0,detail:72};
const labels={original:"原画",silver:"镜面银",ice:"透冰",gold:"鎏金"};
const sat=x=>Math.min(1,Math.max(0,x));
const mix=(a,b,t)=>a+(b-a)*t;
const ease=x=>{const y=sat(x);return y*y*(3-2*y);};
const empty=p=>p.kind==="original"&&!p.twist&&!p.bulge;
function valid(root,d){
  if(d.matter===undefined)return true;
  if(!d.matter||typeof d.matter!=="object"||Array.isArray(d.matter))return false;
  return Object.entries(d.matter).every(([id,p])=>{
    const n=root.getElementById(id);
    return n&&n.parentNode===root&&DailySpace.orderable(n)&&p&&typeof p.kind==="string"&&Object.hasOwn(labels,p.kind)
      &&Object.keys(p).every(key=>Object.hasOwn(stock,key))
      &&(p.detail===undefined||Number.isInteger(p.detail)&&p.detail>=0&&p.detail<=100)
      &&[p.melt,p.twist,p.bulge].every(Number.isInteger)
      &&p.melt>=0&&p.melt<=100&&Math.abs(p.twist)<=120&&Math.abs(p.bulge)<=80
      &&(p.kind!=="original"||!p.melt);
  });
}
function set(d,id,p){
  if(!empty(p)){d.matter??={};d.matter[id]={...p};}
  else if(d.matter){delete d.matter[id];if(!Object.keys(d.matter).length)delete d.matter;}
}
function canvas(w,h){
  const c=document.createElement("canvas");c.width=w;c.height=h;
  return c.getContext("2d",{willReadFrequently:true});
}
async function capture(source,id,host){
  const node=source.getElementById(id);
  const svg=DailySpace.isolated(source,node),part=svg.getElementById(id);
  part.removeAttribute("transform");part.removeAttribute("display");
  svg.setAttribute("width",640);svg.setAttribute("height",640);
  Object.assign(svg.style,{position:"absolute",top:"0",left:"0",visibility:"hidden",pointerEvents:"none"});
  host.append(svg);
  let box;
  try{box=DailySpace.bounds(svg,part);}finally{svg.remove();svg.removeAttribute("style");}
  const length=Math.max(box.w,box.h);
  if(!Number.isFinite(length)||!(length>0))throw Error("这一层没有可用的轮廓");
  const pad=length*.024,k=820/length;
  const nx=Math.ceil((box.w+2*pad)*k),ny=Math.ceil((box.h+2*pad)*k);
  svg.setAttribute("viewBox",[box.x-pad,box.y-pad,nx/k,ny/k].join(" "));
  svg.setAttribute("preserveAspectRatio","none");
  const ctx=await DailyLayout.raster(svg,nx,ny);
  const buf=ctx.getImageData(0,0,nx,ny).data;
  let l=nx,t=ny,r=0,b=0;
  for(let j=0;j<ny;j++)for(let i=0;i<nx;i++)if(buf[(j*nx+i)*4+3]>=12){
    l=Math.min(i,l);t=Math.min(j,t);r=Math.max(i+1,r);b=Math.max(j+1,b);
  }
  if(l>=r||t>=b)throw Error("没有读到轮廓，请选择可见图层。");
  return {image:ctx.canvas,crop:[l,t,r-l,b-t],w:(r-l)/k,h:(b-t)/k,x:box.x-pad+l/k,y:box.y-pad+t/k};
}
// Three box passes approximate a Gaussian. Heights at multiple radii
// generate rounded edges and a slowly changing normal across broad faces.
function blur(input,w,h,radius,count=3){
  const r=Math.max(1,Math.round(radius)),inv=1/(2*r+1);
  let a=input.slice(),tmp=new Float32Array(w*h);
  for(let i=0;i<count;i++){
    for(let y=0;y<h;y++){
      const start=y*w;
      let sum=0;for(let x=0;x<r&&x<w;x++)sum+=a[start+x];
      for(let x=0;x<w;x++){
        if(x+r<w)sum+=a[start+x+r];
        if(x>r)sum-=a[start+x-r-1];
        tmp[start+x]=sum*inv;
      }
    }
    for(let x=0;x<w;x++){
      let sum=0;for(let y=0;y<r&&y<h;y++)sum+=tmp[x+y*w];
      for(let y=0;y<h;y++){
        if(y+r<h)sum+=tmp[x+(y+r)*w];
        if(y>r)sum-=tmp[x+(y-r-1)*w];
        a[x+y*w]=sum*inv;
      }
    }
  }
  return a;
}
const ellipse=(g,x,y,rx,ry,angle=0)=>{
  g.beginPath();g.ellipse(x,y,rx,ry,angle,0,2*Math.PI);g.fill();
};
function pool(g,x,ground,u,width,m){
  const w=width*(.76*Math.sqrt(m)),h=u*(.018+.112*m);
  g.save();g.translate(x,ground+u*.008);g.scale(w,h);g.beginPath();
  for(let n=0;n<=144;n++){
    const a=n*Math.PI/72;
    const r=1+.083*Math.sin(5*a+.7)+.066*Math.cos(7*a+1.6)+.028*Math.sin(13*a);
    g.lineTo(r*Math.cos(a),r*Math.sin(a));
  }
  g.closePath();g.fill();
  if(m>.15){
    const spread=ease((m-.15)/.28);
    ellipse(g,-.69,1.23,.107*spread,.146*spread,-.16);
    ellipse(g,-1.04,.74,.042*spread,.10*spread);
    ellipse(g,1.08,-.55,.055*spread,.161*spread);
    ellipse(g,.54,1.24,.087*spread,.164*spread,-.25);
  }
  g.restore();
}
// Pull material from the existing lower edges. Unsupported trails grow
// downwards, then join the foot pool. Neither operation moves other layers.
function drops(g,pixels,w,h,u,cx,ground,width,m){
  const step=Math.max(2,Math.floor(width*.016));
  const bottom=new Int32Array(w);
  for(let i=0;i<w;i++)for(let j=ground-1;j>=0;j--)if(pixels[4*(j*w+i)+3]>115){bottom[i]=j;break;}
  g.fillStyle="white";
  // Short gaps between the lower contour and the surface close first.
  // Avoid leaving little windows in the base of the melting object.
  const bridge=u*(.018+.164*ease((m-.12)/.39)+.16*ease((m-.5)/.3));
  for(let x=0;x<w;x++)if(bottom[x]&&ground-bottom[x]<bridge){
    g.fillRect(x,bottom[x]-1,1,ground-bottom[x]+2);
  }
  for(const [offset,speed,rad] of [[-.391,.70,.026],[-.319,1.1,.015],[-.068,.55,.021],[.29,1.22,.019],[.36,.89,.035]]){
    const x=Math.round(cx+width*offset), y=bottom[x];
    if(!y||!bottom[x-step]||!bottom[x+step]||ground-y<Math.max(bridge,u*.15))continue;
    const r=rad*width*Math.min(1,m*4),len=Math.min(ground-y+u*.014,m*speed*u*.52);
    if(len<r*1.2)continue;
    const yy=y+len,neck=y-r*.96;
    g.beginPath();g.moveTo(x-r*1.3,neck);
    g.bezierCurveTo(x-r*.52,y+r,x-r*.39,yy-r*1.95,x-r*.85,yy-r*.55);
    g.bezierCurveTo(x-r*1.48,yy+r*1.1,x+r*1.48,yy+r*1.1,x+r*.85,yy-r*.55);
    g.bezierCurveTo(x+r*.45,yy-r*1.95,x+r*.7,y+r,x+r*1.3,neck);
    g.closePath();g.fill();
    const next=yy+r*1.9+u*Math.pow(Math.max(0,m-.29),2)*1.25;
    if(speed<.8&&m>.29&&next<ground)ellipse(g,x,next,r*.63,r*.8);
  }
}
// Carry interior markings through the same deformation as the silhouette.
// Use a luminance relief, leaving reflections and fresh liquid independent.
function relief(rgba,w,h,u){
  const tone=new Float32Array(w*h),bins=new Uint32Array(256);
  let count=0;
  for(let i=0;i<tone.length;i++){
    const k=i*4;
    if(rgba[k+3]<18)continue;
    const value=Math.round(.25*rgba[k]+.64*rgba[k+1]+.11*rgba[k+2]);
    tone[i]=value;bins[value]++;count++;
  }
  function bound(fraction){
    let sum=0;
    for(let j=0;j<256;j++)if((sum+=bins[j])>=count*fraction)return j;
    return 255;
  }
  const lo=bound(.035),hi=bound(.965),mid=(lo+hi)*.5,range=Math.max(86,hi-lo);
  for(let i=0;i<tone.length;i++)tone[i]=(sat(.5+(tone[i]-mid)/range)-.5)*rgba[i*4+3]/255;
  return {tone,base:blur(tone,w,h,.008*u,2)};
}
// Studio reflection: a tall north window, the horizon and the warm floor.
// Use different normals for the liquid surface and the upright volume.
function shade(ctx,u,cx,ground,m,kind,texture,detail){
  const {width:w,height:h}=ctx.canvas,n=w*h;
  const img=ctx.getImageData(0,0,w,h),px=img.data;
  const alpha=new Float32Array(n);
  for(let i=0;i<n;i++)alpha[i]=px[4*i+3]/255;
  const contour=blur(alpha,w,h,u*(.003+.007*m));
  for(let i=0;i<n;i++)alpha[i]=sat((contour[i]-.48)*Math.max(3,u*(.007+.014*m))+.5);
  const edge=blur(alpha,w,h,.012*u),body=blur(alpha,w,h,.052*u),soft=blur(alpha,w,h,.112*u);
  const gold=kind==="gold",ice=kind==="ice";
  for(let i=w+1;i<n-w-1;i++){
    const k=i*4;
    if(!alpha[i]){px[k+3]=0;continue;}
    const x=(i%w-cx)/u,y=(Math.floor(i/w)-ground)/u;
    const liquid=m?ease((y+.065+.085*m)/.078):0;
    const dx=u*(.075*(edge[i-1]-edge[i+1])+.174*(body[i-1]-body[i+1])+.248*(soft[i-1]-soft[i+1]));
    const dy=u*(.075*(edge[i-w]-edge[i+w])+.174*(body[i-w]-body[i+w])+.248*(soft[i-w]-soft[i+w]));
    const depth=detail*(1-.8*liquid),surface=texture?.base;
    const ax=surface ? depth*.0032*u*(surface[i-1]-surface[i+1]) : 0;
    const ay=surface ? depth*.0032*u*(surface[i-w]-surface[i+w]) : 0;
    const reliefLight=surface ? depth*(texture.tone[i]+.49*(texture.tone[i]-surface[i])) : 0;
    const nx=dx+ax+.32*x+.035*Math.sin(19*y+8*x);
    const ny=dy+ay+.45*(y+.42)-liquid*.74+.022*Math.cos(18*x-15*y);
    const inv=1/(1+nx*nx+ny*ny),a=2*nx*inv,b=2*ny*inv,c=2*inv-1;
    const v=b+.12*a+.07*Math.sin(3*a-1.7*c)+.035*Math.sin(x*14);
    const strip=ease((.105-Math.abs(a+.54+.19*b-.13*c))/.028)*ease((.36-b)/.32);
    const rim=1-ease((edge[i]-.48)*9);
    const glint=Math.pow(sat(-.58*a-.705*b+.407*c),42)+.8*Math.pow(sat(.874*a+.135*b-.465*c),85);
    let red,green,blue,opacity=255;
    if(ice){
      const frost=sat(.56-.25*b-.29*a+.08*c+.09*Math.sin(12*x-9*y)+reliefLight*.87);
      const f=16*x+9*y+.55*a,g=13*y-8*x+.77*b;
      const ridge=Math.abs(Math.sin(f+Math.abs(Math.sin(g))*1.35))*Math.abs(Math.cos(g+.25*Math.sin(f)));
      const crystal=Math.pow(1-ridge,26)*(.26+.21*Math.cos(x*18+y*12));
      const caustic=Math.pow(sat(1-Math.abs(v-.11)),9)*.7;
      const light=sat(.93*strip+.72*glint+rim*.97+crystal+caustic+Math.pow(sat(-b),13)*.51);
      red=mix(6+194*frost,250,light);
      green=mix(117+127*frost,255,light);
      blue=mix(165+92*frost,255,light);
      opacity=84+171*sat(.10+.46*(1-c)+light+crystal);
    }else{
      const sky=ease((.025-v)/.025);
      const skylight=.28+.63*ease((v+1.15)/1.29);
      const floor=.085+.89*ease((v-.055)/.52)-.41*ease((v-.52)/.46);
      const shade=.77+.23*ease((a+.86)/1.48);
      const horizon=ease((.093-Math.abs(v-.005))/.056);
      const slat=.87*ease((.047-Math.abs(a-.55-.15*b+.28*c))/.014)*ease((.86-b)/.19);
      const shine=sat(.95*strip+slat+glint+rim*.76+Math.pow(sat(-.54*a-.7*b+.47*c),10)*.28);
      const intensity=sat(mix(floor,skylight,sky)*shade-.16*horizon+.034*Math.sin(4.6*a+8*b)+.12*rim+.78*reliefLight);
      const cool=sat(sky+.42*(.3-c)),warm=ease((v-.35)/.23);
      if(gold){
        red=53+216*Math.pow(intensity,.62);green=18+207*Math.pow(intensity,1.12);blue=9+138*intensity*intensity;
      }else{
        red=14+245*intensity-31*cool+20*warm;
        green=24+224*intensity+5*cool-7*warm;
        blue=39+205*intensity+19*cool-24*warm;
      }
      const gloss=shine*(1-.39*depth);
      red=mix(red,255,gloss);green=mix(green,255,gloss);blue=mix(blue,gold?219:253,gloss);
    }
    px[k]=red;px[k+1]=green;px[k+2]=blue;px[k+3]=opacity*alpha[i];
  }
  ctx.putImageData(img,0,0);
  if(ice){
    ctx.save();ctx.globalCompositeOperation="source-atop";
    for(let i=0;i<91;i++){
      const x=cx+.48*u*Math.sin(131*i+8),y=ground-u*(.44+.51*Math.cos(83*i+1));
      const r=u*(.0015+.006*(.5+.5*Math.cos(i*3.41))**4);
      ctx.fillStyle="#12618c4a";ellipse(ctx,x,y,r*1.2,r*1.15);
      ctx.fillStyle="#ffffffcf";ellipse(ctx,x-r*.24,y-r*.41,r*.65,r*.59);
    }
    ctx.restore();
  }
}
function draw(seed,p,res){
  const U=Math.max(seed.w,seed.h),u=res,k=u/U;
  const w0=seed.w*k,h0=seed.h*k,m=p.melt/100,surface=p.kind!=="original";
  const w=Math.ceil(w0+u*(m ? .96 : .44)),h=Math.ceil(h0+.51*u),cx=Math.floor(w/2),ground=Math.floor(u*.24+h0);
  const src=canvas(w,h),ctx=canvas(w,h);
  src.drawImage(seed.image,...seed.crop,cx-w0/2,ground-h0,w0,h0);
  const img=src.getImageData(0,0,w,h),buf=img.data;
  const output=ctx.createImageData(w,h),dst=output.data;
  const strength=p.bulge*.009,angle=-p.twist*Math.PI/180;
  const center=ground-h0/2,compression=1-.26*m-.71*m*m;
  const horizontal=1-.33*ease((m-.56)/.44);
  const detail=(p.detail||0)/100*(1-ease((m-.5)/.44));
  for(let j=0;j<h;j++){
    for(let i=0;i<w;i++){
      const dx=(i-cx)/(u*horizontal);
      const flow=1+.11*m*Math.cos(13*dx+1)+.09*m*Math.sin(24*dx+.3);
      const dy=((j-ground)/(compression*flow)+h0/2)/u;
      const t=Math.max(0,1-(dx*dx+dy*dy)/.385);
      const theta=angle*t*t,rad=1-strength*t*t;
      const cosine=rad*Math.cos(theta),sine=rad*Math.sin(theta);
      const x=cx+u*(dx*cosine-dy*sine),y=center+u*(dx*sine+dy*cosine);
      if(x<0||y<0||x>=w-1||y>=h-1)continue;
      const ix=Math.floor(x),iy=Math.floor(y),ax=x-ix,ay=y-iy,k=4*(iy*w+ix),a=4*(j*w+i);
      for(let q=surface&&!detail?3:0;q<4;q++)dst[a+q]=mix(mix(buf[k+q],buf[k+4+q],ax),mix(buf[k+4*w+q],buf[k+4*w+4+q],ax),ay);
    }
  }
  ctx.putImageData(output,0,0);
  if(surface){
    if(m){
      drops(ctx,dst,w,h,u,cx,ground,w0,m);
      ctx.fillStyle="white";pool(ctx,cx,ground,u,w0,m);
    }
    shade(ctx,u,cx,ground,m,p.kind,detail?relief(dst,w,h,u):null,detail);
    if(m){
      ctx.save();ctx.globalCompositeOperation="destination-over";
      ctx.filter="blur("+.014*u+"px)";ctx.fillStyle="rgba(23,32,48,.31)";
      ellipse(ctx,cx+.02*u,ground+.03*u,w0*(.12+.585*Math.sqrt(m)),u*(.023+.09*m));
      ctx.restore();
    }
  }
  const final=ctx.getImageData(0,0,w,h).data;
  let l=w,r=0,t=h,b=0;
  for(let j=0;j<h;j++)for(let i=0;i<w;i++)if(final[4*(j*w+i)+3]>0){
    l=Math.min(i,l);t=Math.min(j,t);r=Math.max(i+1,r);b=Math.max(j+1,b);
  }
  if(l>=r||t>=b)throw Error("这个图层太细，无法渲染，请先还原效果。");
  const cut=canvas(r-l,b-t);cut.drawImage(ctx.canvas,-l,-t);
  return {uri:cut.canvas.toDataURL("image/png"),canvas:cut.canvas,x:seed.x+seed.w/2+(l-cx)/k,
    y:seed.y+seed.h+(t-ground)/k,w:(r-l)/k,h:(b-t)/k};
}
// Only the in-memory rendering is rasterised. Cache by original layer and
// settings. Reopen and history operations rebuild from the same mask.
function create(source,host){
  const seeds=new Map(),images=new Map();
  const prepare=async id=>{
    if(!seeds.has(id))seeds.set(id,capture(source,id,host).catch(e=>{seeds.delete(id);throw e;}));
    const seed=await seeds.get(id);
    seeds.set(id,seed);return seed;
  };
  const render=(id,p,low)=>{
    const key=JSON.stringify([id,p.kind,p.melt,p.twist,p.bulge,p.detail||0]);
    if(images.has(key))return images.get(key);
    const seed=seeds.get(id);
    if(!seed?.image)throw Error("请先载入物件轮廓");
    const image=draw(seed,p,low?252:780);
    if(!low){
      if(images.size>=16)images.delete(images.keys().next().value);
      images.set(key,image);
    }
    return image;
  };
  const apply=(root,d,quick,authoredAnchors=false)=>{
    for(const [id,p] of Object.entries(d.matter||{})){
      const part=root.getElementById(id);
      if(!part||empty(p))continue;
      const frame=render(id,p,quick===id),ns=root.namespaceURI;
      const group=document.createElementNS(ns,"g"),image=document.createElementNS(ns,"image");
      for(const attr of part.attributes)if(attr.name.startsWith("data-")||["display","transform","id"].includes(attr.name))group.setAttribute(attr.name,attr.value);
      group.dataset.layer="true";
      group.dataset.finish=p.kind;
      const seed=seeds.get(id);
      if(!authoredAnchors&&!group.dataset.pivot&&!group.dataset.contact)group.dataset.pivot=[seed.x+seed.w/2,seed.y+seed.h/2].join(" ");
      group.dataset.bbox=[frame.x,frame.y,frame.w,frame.h].join(" ");
      for(const [key,value] of Object.entries({x:frame.x,y:frame.y,width:frame.w,height:frame.h,href:frame.uri,preserveAspectRatio:"none"}))image.setAttribute(key,value);
      image.matterSource=frame.canvas;
      group.append(image);part.replaceWith(group);
    }
  };
  return {prepare,apply};
}
// The album sample is editable geometry with separate background, tabletop,
// shadow and subject. The star itself has no baked-in liquid or reflection.
function plate(){
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 800" data-focus="star-form">
  <defs>
    <linearGradient id="sky" x2=".28" y2="1"><stop stop-color="#487c99"/><stop offset=".54" stop-color="#b6d8dc"/><stop offset="1" stop-color="#f6dcbc"/></linearGradient>
    <linearGradient id="plaster" x1="0" y1=".35" x2="1" y2=".65"><stop stop-color="#b87854"/><stop offset=".29" stop-color="#fbdab6"/><stop offset=".72" stop-color="#ffeed6"/><stop offset="1" stop-color="#e1b798"/></linearGradient>
    <linearGradient id="sand" x1="0" y1="0" x2=".06" y2="1"><stop stop-color="#dabba8"/><stop offset=".38" stop-color="#f3d7bb"/><stop offset="1" stop-color="#f8eee2"/></linearGradient>
    <linearGradient id="bay" x1="0" y1="0" x2=".08" y2="1"><stop stop-color="#699baf"/><stop offset=".44" stop-color="#8cb8c0"/><stop offset="1" stop-color="#c9e3dd"/></linearGradient>
    <linearGradient id="cut" x1=".2" y1="1" x2="1" y2=".25"><stop stop-color="#3f5b71"/><stop offset="1" stop-color="#ad8580"/></linearGradient>
    <linearGradient id="paint" x1=".08" y1="0" x2=".9" y2="1"><stop stop-color="#ffdf90"/><stop offset=".41" stop-color="#ffae54"/><stop offset=".78" stop-color="#df6132"/><stop offset="1" stop-color="#ac4324"/></linearGradient>
    <radialGradient id="glow"><stop stop-color="#fffbde" stop-opacity=".75"/><stop offset="1" stop-color="#ffe3c0" stop-opacity="0"/></radialGradient>
    <filter id="haze" x="-.3" y="-.3" width="1.6" height="1.6"><feGaussianBlur stdDeviation="5"/></filter>
    <filter id="cast" x="-1" width="3" y="-2" height="5"><feGaussianBlur stdDeviation="15"/></filter>
  </defs>
  <g id="star-sky" data-layer="true" data-label-zh="海湾" data-locked="true">
    <path fill="url(#sky)" d="M0 0h1200v580H0z"/>
    <circle cx="310" cy="178" r="250" fill="url(#glow)"/>
    <circle cx="310" cy="178" r="59" fill="#fff7dc"/>
    <g filter="url(#haze)">
      <path d="M0 284Q214 304 285 352T486 370L880 342Q1072 187 1200 207V454H0Z" fill="#718f9f" opacity=".54"/>
      <path d="M737 397Q858 369 903 304T1190 249V418L745 423Z" fill="#435e72" opacity=".75"/>
      <path d="M-40 377H1240V560H-40Z" fill="url(#bay)"/>
      <path d="M325 383h70m-158 16h90m-17 6h116m-160 16h69m-51 7h84m-159 13h85m40 9h132m-92-59h85m141 19h211m-26 26h170" fill="none" stroke="#fffbe7" stroke-width="5" opacity=".83"/>
    </g>
  </g>
  <g id="star-window" data-layer="true" data-label-zh="窗边" data-locked="true">
    <path d="M0 0H437Q157 50 155 314V509H0Z" fill="url(#plaster)"/>
    <path d="M0 0H294Q80 92 78 306V507H0Z" fill="#d69267"/>
    <path d="M0 0H162Q79 77 78 302V517H0Z" fill="#f5c7a2"/>
    <path d="M955 0H1200V534H1015V165Q1010 62 955 0Z" fill="url(#plaster)"/>
    <path d="M1045 0H1200V505H1097V194Q1094 80 1045 0Z" fill="#c88d70"/>
    <path d="M1200 44L1097 281V490H1200Z" fill="#714f50" opacity=".34"/>
  </g>
  <g id="star-plinth" data-layer="true" data-label-zh="石台" data-locked="true">
    <path d="M0 486H1200V800H0Z" fill="url(#sand)"/>
    <path d="M0 486H1200" stroke="#ffeed3" stroke-width="4"/>
    <path d="M0 487H313L0 738ZM1015 487H1200V800H690L1200 539V521Z" fill="url(#cut)" opacity=".32"/>
    <path d="M0 516L416 487H951L141 800H0Z" fill="#fff6dc" opacity=".47"/>
    <path d="M0 766L560 502L551 487L0 717Z" fill="#fffcf0" opacity=".46" filter="url(#haze)"/>
  </g>
  <g id="star-shadow" data-layer="true" data-label-zh="投影" data-follow="star-form" data-follow-mode="floor" data-pivot="600 581" data-decoration="true">
    <ellipse cx="675" cy="593" rx="217" ry="25" fill="#69423a" opacity=".41" filter="url(#cast)"/>
    <ellipse cx="611" cy="596" rx="191" ry="8" fill="#553937" opacity=".46" filter="url(#haze)"/>
  </g>
  <g id="star-form" data-layer="true" data-label-zh="星星" transform="translate(0 -45)" data-contact="465 637" data-pivot="600 637" data-support="star-plinth" data-depends-on="star-plinth">
    <path fill="url(#paint)" stroke="#ffdda0" stroke-width="3" d="M563 143Q600 63 637 143L698 265L836 285Q918 298 856 359L756 454L780 587Q792 665 720 627L600 565L480 627Q408 665 420 587L444 454L344 359Q282 298 364 285L502 265Z"/>
  </g></svg>`;
}
return {plate,create,set,empty,valid,stock,labels};
})();
