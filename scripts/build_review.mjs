function measureAd(sweep){
  // Injected at build time into a local copy of the demo module. These are ID masks, not color guesses.
  const textMap=tex(3072,1792,(c,w,h)=>{
    c.fillStyle="black";c.fillRect(0,0,w,h);c.translate(w/2,0);
    text(c,"借海",0,399,'bold 331px "STKaiti","KaiTi",serif',"white");
  });
  const canvas=document.createElement("canvas");canvas.width=W;canvas.height=H;
  const g=canvas.getContext("2d",{willReadFrequently:true});
  const black=new T.MeshBasicMaterial({color:0}),bright=new T.MeshBasicMaterial({color:0xffffff});
  const letters=new T.MeshBasicMaterial({map:textMap});
  const meshes=[];
  geo.traverse(n=>{if(n.isMesh)meshes.push(n)});
  const isBody=n=>n.parent===can&&!beads.includes(n);
  function lidPart(n){
    // Rim, flat lid, opening and tab above y=2, not the metal neck.
    return isBody(n)&&n.position.y>2;
  }
  function count(mask){return mask.reduce((a,b)=>a+b,0)}
  function at(angle,style){
    $("tilt").value=angle;$("spin").value=0;choose(style);
    const keep=meshes.map(n=>[n,n.material,n.visible]);
    const oldSpace=renderer.outputColorSpace;
    renderer.outputColorSpace=T.LinearSRGBColorSpace;
    function mask(which,isolated=false){
      for(const [n,,visible] of keep){
        n.visible=visible&&(!isolated||isBody(n));
        n.material=which(n)||black;
      }
      renderer.render(geo,cam);
      g.clearRect(0,0,W,H);g.drawImage(renderer.domElement,0,0);
      const data=g.getImageData(0,0,W,H).data,m=new Uint8Array(W*H);
      for(let i=0;i<m.length;i++)m[i]=+(data[4*i]*data[4*i+3]>=128*255);
      return m;
    }
    const brandMask=mask(n=>n===body&&letters);
    const lidMask=mask(n=>lidPart(n)&&bright);
    const dropsMask=mask(n=>beads.includes(n)&&bright);
    const isolated=mask(n=>isBody(n)&&bright,true);
    const product=mask(n=>(isBody(n)||beads.includes(n))&&bright);
    for(const [n,m,v] of keep){n.material=m;n.visible=v}
    renderer.outputColorSpace=oldSpace;
    return {product,numbers:{brand:count(brandMask),lid:count(lidMask),dew:count(dropsMask),product:count(product),alone:count(isolated)}};
  }
  if(sweep){
    const small=document.createElement("canvas");small.width=448;small.height=560;
    const g=small.getContext("2d");g.imageSmoothingQuality="high";
    const samples=[];
    for(let i=0;i<=46;i++){
      const m=at(i,0);
      g.drawImage(pic,0,0,448,560);
      samples.push({angle:i,...m.numbers,preview:small.toDataURL("image/webp",.94)});
    }
    const limit=samples[13].brand*.95;
    const best=samples.filter(m=>m.brand>=limit).sort((a,b)=>b.lid-a.lid||b.brand-a.brand)[0];
    $("tilt").value=best.angle;choose(0);
    return {selected:best.angle,samples,png:pic.toDataURL()};
  }
  const front=at(13,0),high=at(42,0),flat=at(13,1);
  let union=0,common=0;
  for(let i=0;i<W*H;i++){union+=front.product[i]|flat.product[i];common+=front.product[i]&flat.product[i]}
  return {front:front.numbers,high:high.numbers,flat:flat.numbers,union,common,iou:100*common/union,W,H};
}

function shotAnalysis(img){
  const c=document.createElement("canvas");c.width=561;c.height=702;
  const g=c.getContext("2d",{willReadFrequently:true});
  if(img.width!==1366||img.height!==850)throw Error("Expected the two original 1366 × 850 captures");
  g.drawImage(img,236,74,561,702,0,0,561,702);
  const a=g.getImageData(0,0,561,702).data;
  const pixel=(x,y)=>a.subarray(4*(y*561+x),4*(y*561+x+1));
  let gap=1e6,top=702,low=0;
  for(let y=169;y<254;y++){
    let end=0;
    for(let x=21;x<308;x++){
      const [r,green,b]=pixel(x,y);
      if(r<100&&green<151&&b<152&&green-r>15){end=x;top=Math.min(top,y);low=Math.max(low,y)}
      if(x>208&&r>=202&&green>=148&&b<162){
        if(end)gap=Math.min(gap,x-end-1);
        break;
      }
    }
  }
  let ink=0,lemon=0,clip=0;
  for(let y=289;y<=311;y++)for(let x=133;x<=151;x++){
    const [r,green,b]=pixel(x,y);
    if(r<100&&green-r>=25&&b-r>=30)ink++;
  }
  for(let y=475;y<608;y++)for(let x=65;x<201;x++){
    if((x-135)**2+(y-540)**2>65*65)continue;
    const [r,green]=pixel(x,y);lemon++;clip+=+(r>=250&&green>=250);
  }
  return {gap,top,low,height:low-top+1,ink,clip:100*clip/lemon};
}

// Run from the repository root. Read only the explicitly named local examples.
import {chromium} from "../apps/scene-builder/node_modules/playwright-core/index.mjs";
import {existsSync, readFileSync, writeFileSync, mkdirSync} from "node:fs";
import {resolve,join} from "node:path";
import {strict as assert} from "node:assert";
// Make the offline angle viewer and its table from the same measurements.
const sweepFolder = folder=>{
  const {samples,selected}=JSON.parse(load(join(folder,"sweep.json")));
  const base=samples[13];
  assert.ok(base.brand>0&&base.lid>0&&samples.every((m,i)=>m.angle===i&&m.lid>0));
  const html=load(new URL("./review_angles.html",import.meta.url));
  writeFileSync(join(folder,"机位取舍.html"),html.replace("/*SAMPLES*/[]",()=>JSON.stringify(samples)));
  const csv=["俯视角度,品牌字 px²,罐顶 px²,相对13度保留品牌字 %,罐顶较13度变化 %,保留95%且罐顶最大,罐体可见 px²,罐壁水珠 px²"];
  for(const s of samples)csv.push([s.angle,s.brand,s.lid,(s.brand/base.brand*100).toFixed(4),
    (100*(s.lid/base.lid-1)).toFixed(4),s.angle===selected?"是":"",s.product,s.dew].join(","));
  writeFileSync(join(folder,"机位数据.csv"),"\uFEFF"+csv.join("\r\n"));
};
const args=process.argv.slice(2).filter(arg=>arg!=="--sweep");
const folder=resolve(args[0]||"output/review");
const assets=resolve("skills/redraw-in-layers/assets/editor");
const examples=resolve("examples/daily-review");
const history=resolve(args[1]||examples);
const plans=resolve(args[2]||examples);
mkdirSync(folder,{recursive:true});
const load=p=>readFileSync(p,"utf8");
const img=p=>"data:image/png;base64,"+readFileSync(p).toString("base64");
const bin=process.env.CHROME_PATH||["C:/Program Files/Google/Chrome/Application/chrome.exe","C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"].find(existsSync);
const browser=await chromium.launch({executablePath:bin,headless:true});
try{
  const page=await browser.newPage({offline:true});
  page.on("pageerror",e=>console.error(e.message.slice(0,256)));
  // Use the dependency already pinned in the scene builder lockfile. The
  // template keeps its MIT notice. Archived self-contained scenes also work.
  const html=load(join(history,"ad.html")).replace("/*__BUNDLED_THREE_CJS__*/",()=>
    load(new URL("../apps/scene-builder/node_modules/three/build/three.cjs",import.meta.url)));
  const at=html.lastIndexOf("</script>");
  assert.ok(at>0&&html.includes("bold 331px")&&html.includes("const beads="));
  const sweep=process.argv.includes("--sweep");
  page.setDefaultTimeout(300000);
  await page.setContent(html.slice(0,at)+"\nwindow.results=("+measureAd.toString()+")("+sweep+");"+html.slice(at));
  await page.waitForFunction(()=>window.results,null,{timeout:60000});
  const masks=await page.evaluate(()=>window.results);
  if(sweep){
    assert.equal(masks.samples.length,47);
    writeFileSync(join(folder,"sweep.json"),JSON.stringify({selected:masks.selected,samples:masks.samples}));
    writeFileSync(join(folder,"candidate.png"),Buffer.from(masks.png.split(",")[1],"base64"));
    sweepFolder(folder);
    console.log("Best angle at 95%",masks.selected);
  }else{
  const canvas=await browser.newPage({offline:true});
  await canvas.addScriptTag({content:shotAnalysis.toString()});
  async function picture(src,crop=false){
    return canvas.evaluate(async ({url,crop})=>{
      const i=new Image();i.src=url;await i.decode();
      const out=document.createElement("canvas");
      const [x,y,w,h]=crop?[236,74,561,702]:[0,0,i.width,i.height];
      const k=Math.min(1,1024/Math.max(w,h));
      out.width=Math.round(k*w);out.height=Math.round(k*h);
      const g=out.getContext("2d",{willReadFrequently:true});g.imageSmoothingQuality="high";
      g.drawImage(i,x,y,w,h,0,0,out.width,out.height);
      return {url:out.toDataURL(),metrics:crop?shotAnalysis(i):null};
    },{url:img(src),crop});
  }
  const old=await picture(join(history,"ad-before.png"),true),now=await picture(join(history,"studio.png"),true);
  const values={old:old.metrics,now:now.metrics,masks};
  console.log(values);
  writeFileSync(join(folder,"measurements.json"),JSON.stringify(values,null,2));


  assert.ok(values.old.gap===0&&values.now.gap>0&&values.now.ink>values.old.ink);
  assert.ok(masks.high.brand<masks.front.brand&&masks.high.lid>masks.front.lid&&masks.iou>98);
  const cases=[];
  const measure=(key,label,a,b,unit,help,goal={},focus=null)=>({key,label,a,b,unit,help,goal,focus});
  const region=(name,rect,protect=false)=>({name,rect,protect});
  const file=async (name,p,meta)=>({name,url:(await picture(p)).url,map:meta?JSON.parse(load(meta)):null});
  const demo=(title,key)=>file(title,join(history,key+".png"));
  const framed=(title,key)=>file(title,join(plans,"plan-"+key+".png"),join(plans,"plan-"+key+".json"));
  const shot=(key,name,unit,help,goal,focus)=>measure(key,name,values.old[key],values.now[key],unit,help,goal,focus);
  cases.push({
    tab:"海报改稿",title:"给标题留出空隙",brief:"同一张海报的两次实际截屏。留意“边”字的收笔和水珠下面的“檬”。",
    source:"两次桌面截图均为 1366 × 850，取左上角为 (236, 74) 的 561 × 702 海报。下面的字形测量使用截图像素，只适用这一版式。",
    question:"看完能否说出「借海」和「柠檬冰茶」？",a:{name:"调整前",url:old.url},b:{name:"调整后",url:now.url},
    rows:[
      shot("gap","标题到罐身","px","标题第二行与黄色罐身在同一水平行之间的最小空白。0 代表相接或被挡。",{min:8},[.32,.25,.56,.4]),
      shot("height","第二行字高","px","“到海边”的深色字形外框高度。字缩小了，检查是否还在自己能接受的范围内。",{min:64},[.025,.23,.49,.39]),
      shot("ink","“檬”字深色像素","px²","固定框内的深青色像素数。用它检查水珠挡字的情况，不能换算成辨认率。",{min:110},[.188,.388,.301,.47]),
      shot("clip","果肉亮黄占比","%","在柠檬圆形取样区内，红、绿通道都达到 250 的像素占比。变少可能保留更多色阶，也会改变发光感。",{},[.08,.635,.45,.917])
    ],regions:[region("第二行标题",[.04,.24,.49,.39]),region("副标题",[.05,.402,.36,.45]),region("罐身商标",[.526,.29,.756,.404],true)]
  });
  const a=await demo("13° · 正面","ad"),hi=await demo("42° · 俯视","high"),flat=await demo("三渲二","ink");
  const area=(key,title,m,help,goal)=>measure(key,title,masks.front[key],m[key],"px²",help,goal);
  const surface=1280*1600;
  const proj=m=>measure("can","罐体可见占幅",100*masks.front.product/surface,100*m.product/surface,"%","含罐壁水珠。可见产品投影像素数除以海报像素总数。");
  const brandArea=m=>area("brand","品牌字投影",m,"将罐身正面的“借海”单独渲染成遮罩，数可见笔画像素。示例要求至少保留 13° 基准的 95%，和「机位取舍」初始设置一致。面积不能预测观众记住的概率。",{min:Math.ceil(.95*masks.front.brand)});
  const lidArea=m=>area("lid","罐顶投影",m,"顶部卷边、顶盖、拉环与开口的可见像素，排除侧壁和罐颈。");
  const dewArea=m=>area("dew","罐壁水珠投影",m,"计入覆盖罐身的水珠，不含背景悬浮的装饰水珠。面积减少不等于清凉感下降。");
  const source="用借海试作的同一模型，在 1280 × 1600 下单独渲染可见物件遮罩。取样图长边 1024，投影读数来自原始分辨率。";
  const parts=[region("罐体与罐盖",[.47,.1,.905,.84]),region("海报主标题",[.015,.09,.448,.36],true)];
  cases.push({tab:"3D 机位",title:"看清品牌，还是看清拉环？",brief:"只将俯视角从 13° 改到 42°。示例优先保留品牌字面积。想展示拉环，可改用罐顶面积作目标。",source,
    question:"能否准确说出罐身品牌「借海」？",a,b:hi,
    rows:[brandArea(masks.high),lidArea(masks.high),proj(masks.high),dewArea(masks.high)],regions:parts});
  cases.push({tab:"三渲二",title:"换画法，保留商品轮廓",brief:"机位与品牌贴图不变。两版产品遮罩的交并比为 "+masks.iou.toFixed(2)+"%。看变化集中在什么材质上。",source,
    question:"能否说出画中饮料是柠檬冰茶？",a:{...a,name:"立体渲染"},b:flat,
    rows:[brandArea(masks.flat),dewArea(masks.flat),proj(masks.flat),lidArea(masks.flat)],regions:[parts[0],region("主标题和底色",parts[1].rect)],extra:{maskIoU:masks.iou,common:masks.common,union:masks.union}});
  cases.push({tab:"插画叙事",title:"把白帆带走，保留原来的海边",brief:"检查船原来的位置、杯中和桌上的投影。文字和左上角天空保持原样，故事能否看懂需要另测。",
    question:"能否主动提到杯中有帆船或装着海？",source:"借一点海两次导出的明信片。选区位置固定，变化比例为阈值以上的像素数除以选区面积。",
    a:await demo("白帆在海上","plain"),b:await demo("白帆在杯中","postcard"),rows:[],
    regions:[region("海上原位",[.30,.275,.45,.455]),region("杯中",[.545,.24,.77,.60]),region("桌上投影",[.735,.735,.91,.815]),region("题字与邮戳",[0,.875,1,1],true),region("左上天空",[.02,.04,.47,.239],true)]});
  cases.push({tab:"材质",title:"金属表面还认得出果肉吗？",brief:"固定镜面银和 32% 融化，只改保留纹理。看分瓣能否辨认，杯子与海面是否被误改。",
    question:"能否说出桌上变成银色的物体是柠檬？",source:"材质版导出的柠檬试作。强边读数反映亮度突变，不等于果肉识别率。",
    a:await file("纹理 0%",join(examples,"silver.png")),b:await file("纹理 86%",join(examples,"texture.png")),
    regions:[region("柠檬与叶片",[.08,.60,.515,.99]),region("杯子",[.53,.22,.85,.92],true),region("海天",[0,0,.485,.56],true)],rows:[]});
  const p=await framed("杯子特写","close"),q=await framed("近果远杯","fruit");
  const comp=p.map.comparison,comp2=q.map.comparison;
  cases.push({tab:"物体关系",title:"从杯子特写到近果远杯",brief:"比较杯身与桌面柠檬的相对大小。可以在下方切换图层，查看遮挡、出框和拉伸。",source:"日常画室两次真实导出及同名位置表。按图层 ID 配对，画内和遮挡按透明度加权估算。",
    question:"能否主动提到桌面近处的柠檬？",a:p,b:q,layer:"layer-glass",regions:[],
    rows:[measure("ratio","杯果高度比",comp.heightRatio,comp2.heightRatio,"倍","杯身完整外框高度除以柠檬外框高度。示例想让两者接近一样高。",{min:.9,max:1.1}),
      measure("gap","轮廓间距占画宽",100*comp.separation.gap,100*comp2.separation.gap,"%","画内两层轮廓最近处的距离除以画宽。")]});
  const targets={"海报改稿":"罐身商标","3D 机位":"罐体与罐盖","三渲二":"罐体与罐盖","插画叙事":"杯中","材质":"柠檬与叶片"};
  for(const entry of cases){
    entry.initial=entry.tab==="插画叙事";
    entry.designRegion=targets[entry.tab];
    if(entry.designRegion)assert.ok(entry.regions.some(r=>r.name===entry.designRegion));
  }
  const bundle=[load(join(assets,"daily-review-core.js")),load(join(assets,"daily-review.js"))].join("\n");
  const data=JSON.stringify(cases).replaceAll("<","\\u003c");
  const intro='<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data: blob:; style-src \'unsafe-inline\'; script-src \'unsafe-inline\'; base-uri \'none\'; form-action \'none\'"><title>叠绘 · 版本对照</title><body style="margin:0"><script>';
  writeFileSync(join(folder,"版本对照.html"),intro+bundle+"\nDailyReview.open("+data+");</script></body></html>");
  console.log("Built",folder);
  }
}finally{await browser.close()}
