// Run from the repository root. Uses the Playwright already installed for Scene Builder.
import { chromium } from "../apps/scene-builder/node_modules/playwright-core/index.mjs";
import { readFileSync, existsSync, mkdtempSync, mkdirSync, writeFileSync, copyFileSync, cpSync } from "node:fs";
import { spawn, execFileSync } from "node:child_process";
import { resolve, join } from "node:path";
import { pathToFileURL } from "node:url";
import { strict as assert } from "node:assert";
const python=process.argv[2]||"python";
const bin=process.env.CHROME_PATH||["C:/Program Files/Google/Chrome/Application/chrome.exe","C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"].find(p=>existsSync(p));
mkdirSync("output",{recursive:true});
const out=mkdtempSync(resolve("output/daily-"));
console.log("Evidence:",out);
const offline=join(out,"studio.html");
if(process.argv[3])copyFileSync(process.argv[3],offline);
else execFileSync(python,["-B","scripts/build_daily.py",offline],{windowsHide:true});
const servers=[];
async function serve(name) {
  const dir=join(out,name);
  cpSync("examples/"+name,dir,{recursive:true});
  const child=spawn(python,["-B","-u","-X","utf8","skills/redraw-in-layers/scripts/layered_redraw.py","serve",dir,"--daily","--port","0"],{windowsHide:true});
  servers.push(child);
  child.stderr.on("data",b=>console.log(b.toString().slice(0,500)));
  return await new Promise((ok,no)=>{
    const timeout=setTimeout(()=>no(new Error("Server did not start")),10000);
    let text="";
    child.stdout.on("data",b=>{
      if(!text.includes("daily.html"))text+=b;
      const url=text.match(/http:\/\/127\.0\.0\.1:\d+\/daily\.html/);
      if(url){clearTimeout(timeout);ok(url[0]);}
    });
    child.once("error",no);
  });
}
const browser=await chromium.launch({executablePath:bin,headless:true});
const errors=[],external=[],sizes=[];
async function studioPage(offlineMode=false){
  const context=await browser.newContext({viewport:{width:1366,height:850},acceptDownloads:true,offline:offlineMode});
  context.setDefaultTimeout(20000);
  context.on("page",p=>{
    p.on("pageerror",e=>{errors.push(e.message);console.log("page error",e.message);});
    p.on("console",m=>{if(m.type()==="error")console.log("console error",m.text().slice(0,200));});
  });
  await context.route("**/*",r=>{
    if(/^https?:/.test(r.request().url())&&!r.request().url().startsWith("http://127.0.0.1:")){
      external.push(r.request().url().slice(0,90));return r.abort();
    }
    return r.continue();
  });
  return context.newPage();
}
let p=await studioPage();
const click=s=>p.locator(s).click();
const ready=()=>p.waitForSelector("#art svg",{state:"visible"});
const shot=async(name)=>{
  await p.waitForTimeout(100);
  await p.screenshot({path:join(out,name+".png"),fullPage:true});
};
const attr=(id,name)=>p.locator("#art #"+id).getAttribute(name);
const confirm=()=>click('#check [value="ok"]');
const downloads={};
const save=async(s,name)=>{
  const start=performance.now();
  const [file]=await Promise.all([p.waitForEvent("download",{timeout:30000}),click(s)]);
  await file.saveAs(join(out,name));
  downloads[name]=Math.round(performance.now()-start);
};
async function loadFile(path){
  await p.setInputFiles("#file",path);
  await confirm();
  await p.waitForFunction(()=>!document.querySelector("main").inert);
}
async function range(id,value){
  await p.locator("#"+id).evaluate((n,v)=>{
    n.value=v;
    n.dispatchEvent(new Event("input",{bubbles:true}));
    n.dispatchEvent(new Event("change",{bubbles:true}));
  },value);
}
async function drag(a,b,dx,dy){
  const box=await p.locator("#paper").boundingBox();
  const x=box.x+a*box.width,y=box.y+b*box.height;
  await p.mouse.move(x,y);await p.mouse.down();
  await p.mouse.move(x+dx,y+dy,{steps:5});await p.mouse.up();
}
async function size(width){
  await p.setViewportSize({width,height:width<600?844:850});
  await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
  const w=await p.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth,
    stage:document.querySelector("#stage").clientWidth,art:document.querySelector("#paper").clientWidth}));
  assert.ok(w.scroll<=w.width&&w.stage>=w.art&&w.art>100,JSON.stringify(w));sizes.push(w);
}
async function checkSpace(){
  await p.context().close();p=await studioPage(true);
  await p.goto(pathToFileURL(offline).href);await ready();
  const measured=()=>p.waitForSelector('#spacePanel[data-state="ready"]');
  const select=async id=>{await click('[data-piece="layer-'+id+'"]');await measured();};
  const link=async(child,leader)=>{
    await select(child);
    await p.selectOption("#leader","layer-"+leader);await measured();
  };
  const offsets=ids=>p.locator("#art svg").evaluate((root,keys)=>keys.map(k=>{
    const n=root.getElementById("layer-"+k);
    const m=root.getScreenCTM().inverse().multiply(n.getScreenCTM());
    return [Math.round(m.e),Math.round(m.f)];
  }),ids);
  await click("#album");await click("#terrace");await measured();
  const group=["glass","slice","shadow","straw","coaster"];
  assert.equal(await p.locator("#objectsList .piece").count(),12);
  assert.equal(await p.inputValue("#target"),"layer-glass");
  assert.match(await p.innerText("#spaceNote"),/落在日照桌面/);
  await save("#saveMap","positions.json");
  const map=JSON.parse(readFileSync(join(out,"positions.json"),"utf8"));
  const glass=map.objects.find(o=>o.id==="layer-glass");
  assert.equal(glass.measurement.contact.state,"on");
  assert.ok(glass.measurement.blockers.every(b=>b.id!=="layer-grain"));
  assert.ok(glass.measurement.obscured>.02&&glass.measurement.obscured<.35);
  await p.mouse.move(5,5);await shot("space");
  const scale=(await p.locator("#paper").boundingBox()).width/1200;
  await drag(.66,.65,-85*scale,-200*scale);await measured();
  assert.deepEqual(await offsets(group),group.map(()=>[-85,-200]));
  assert.deepEqual(await offsets(["lemons","boat","table"]),[[0,0],[0,0],[0,0]]);
  assert.match(await p.innerText("#spaceNote"),/离开日照桌面/);
  await click("#recenter");await measured();
  assert.deepEqual(await offsets(group),group.map(()=>[0,0]));
  await select("slice");
  const start=parseInt(await p.innerText("#covered"));
  await click("#backward");await measured();await click("#backward");await measured();
  assert.ok(parseInt(await p.innerText("#covered"))>start+15);
  await click("#undo");await click("#undo");await measured();
  await select("glass");
  assert.equal(await p.locator('#leader option[value="layer-slice"]').count(),0,"Circular links are not selectable");
  await click("#easy");await click('[data-frame="card"]');await click("#pieces");await measured();
  await select("boat");assert.ok(parseInt(await p.innerText("#inside"))<95);
  await click("#recenter");await measured();
  assert.ok(parseInt(await p.innerText("#inside"))>=99);
  const aligned=await offsets(["boat","wake"]);assert.deepEqual(aligned[0],aligned[1]);
  for(const width of [320,390,768,1024]){
    await p.setViewportSize({width,height:844});await p.waitForTimeout(135);
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth&&
      document.querySelector("#spacePanel").scrollWidth<=document.querySelector("#spacePanel").offsetWidth+1),"Objects overflow at "+width);
  }
  await p.setViewportSize({width:1366,height:850});
  const doc=JSON.parse(readFileSync(join(out,"pixel.draw.json"),"utf8"));
  doc.draft.edits={};doc.kept=[];
  const example=join(out,"layer-links.draw.json");
  writeFileSync(example,JSON.stringify(doc));
  await loadFile(example);await click("#pieces");await measured();
  const pixelScale=(await p.locator("#paper").boundingBox()).width/384;
  const cats=["cat-npc","nameplate-panel","nameplate-text","dialogue-panel"];
  await drag(.65,.47,44*pixelScale,0);await measured();
  assert.equal(await p.inputValue("#target"),"layer-cat-npc");
  assert.deepEqual(await offsets(cats),[[44,0],[0,0],[0,0],[0,0]],"Dependency metadata alone must not move the child");
  assert.ok((await p.locator("#outline").boundingBox()).width<120*pixelScale,"Selection includes transparent canvas");
  await click("#undo");await measured();
  await link("nameplate-panel","cat-npc");await link("nameplate-text","nameplate-panel");
  await select("cat-npc");
  await drag(.65,.47,44*pixelScale,0);await measured();
  const moved=[[44,0],[44,0],[44,0],[0,0]];
  assert.deepEqual(await offsets(cats),moved);
  await click("#undo");await measured();assert.deepEqual(await offsets(cats),cats.map(()=>[0,0]));
  await click("#redo");await measured();assert.deepEqual(await offsets(cats),moved);
  await click("#forward");await measured();await save("#pack","linked.draw.json");
  await save("#export","linked.png");
  await loadFile(join(out,"linked.draw.json"));await click("#pieces");await measured();
  await select("nameplate-text");assert.equal(await p.inputValue("#leader"),"layer-nameplate-panel");
  await save("#export","linked-reopened.png");
  assert.deepEqual(readFileSync(join(out,"linked.png")),readFileSync(join(out,"linked-reopened.png")));
  const invalid=JSON.parse(readFileSync(join(out,"linked.draw.json"),"utf8"));
  invalid.draft.follow["layer-cat-npc"]="layer-nameplate-text";
  writeFileSync(join(out,"cycle.draw.json"),JSON.stringify(invalid));
  await loadFile(join(out,"cycle.draw.json"));
  await p.waitForFunction(()=>document.querySelector("#info").textContent.includes("互相跟随"));
  assert.deepEqual(await offsets(cats),moved);
  console.log("Scene positions, follow chain, clipping, overlap, support, isolation, save and restore passed");
}
async function checkComposition(){
  await p.context().close();p=await studioPage(true);
  await p.goto(pathToFileURL(offline).href+"#compose");await ready();
  const plans=()=>p.waitForFunction(()=>document.querySelector("#planProof").open&&
    document.querySelectorAll("#planSheet img").length===4&&[...document.querySelectorAll("#planSheet img")].every(i=>i.complete&&i.naturalWidth>0));
  const measured=()=>p.waitForSelector('#composePanel[data-state="ready"]');
  const spatial=()=>p.waitForSelector('#spacePanel[data-state="ready"]');
  const ids=["glass","slice","straw","coaster","shadow","boat","wake","lemons","table"].map(n=>"layer-"+n);
  const poses=(keys=ids)=>p.locator("#art svg").evaluate((svg,names)=>names.map(id=>{
    const m=svg.getScreenCTM().inverse().multiply(svg.getElementById(id).getScreenCTM());
    return [m.a,m.b,m.c,m.d,m.e,m.f];
  }),keys);
  const close=(a,b,limit=.025)=>{
    assert.equal(a.length,b.length);
    assert.ok(a.every((x,i)=>Math.abs(x-b[i])<limit),JSON.stringify({a,b}));
  };
  const anchor=(m,x,y)=>[m[0]*x+m[2]*y+m[4],m[1]*x+m[3]*y+m[5]];
  const zero=[1,0,0,1,0,0];
  await plans();await shot("compositions");await click("#planProof .dismiss");await measured();
  const distance=()=>p.innerText("#pairGap").then(parseFloat);
  assert.equal(await p.inputValue("#poseObject"),"layer-glass");
  assert.equal(await p.inputValue("#posePeer"),"layer-lemons");
  const gap=await distance();assert.ok(gap>5);
  await click("#nearer");await measured();assert.ok(await distance()<gap);
  await click("#undo");await measured();assert.equal(await distance(),gap);
  await click("#farther");await measured();assert.ok(await distance()>gap);await click("#undo");await measured();
  await click("#baseline");await measured();
  const [aligned]=await poses();assert.ok(aligned[5]>40&&aligned[5]<110);
  await click("#undo");await measured();
  for(const width of [320,390,768,1024]){
    await size(width);await click("#comparePlans");await plans();
    assert.ok(await p.evaluate(()=>["#composePanel","#planProof"].every(id=>{
      const panel=document.querySelector(id);return panel.scrollWidth<=panel.clientWidth+1;
    })));
    if(width===390)await shot("composition-mobile");
    await click("#planProof .dismiss");
    if(width===390){
      await click("#distort");
      await p.locator("#poseLean").scrollIntoViewIfNeeded();
      await p.waitForFunction(()=>document.querySelector("#paper").getBoundingClientRect().top>=0);
      const {y,height}=await p.locator("#paper").boundingBox(),control=await p.locator("#poseLean").boundingBox();
      assert.ok(y+height<control.y&&control.y+control.height<=844);
      await p.screenshot({path:join(out,"composition-controls.png")});
      await click("#distort");
    }
  }
  await size(1366);
  for(const [index,name] of ["close","fruit","space"].entries()){
    await click("#planStrip button:nth-child("+(index+1)+")");await measured();
    const values=await poses();
    const [cup,slice,straw,coaster,shade,boat,wake,fruit,table]=values;
    close(cup,slice);close(cup,coaster);close(cup,shade);close(table,zero);
    assert.ok(Math.abs(straw[1])>.01&&Math.abs(fruit[1])>.01);
    close(anchor(boat,448,366),anchor(wake,448,366));
    await save("#export","plan-"+name+".png");await click("#keep");
    await click("#pieces");await spatial();await save("#saveMap","plan-"+name+".json");
    const map=JSON.parse(readFileSync(join(out,"plan-"+name+".json"),"utf8"));
    const find=key=>map.objects.find(n=>n.id==="layer-"+key);
    assert.equal(find("glass").measurement.contact.state,"on");
    assert.equal(find("lemons").measurement.contact.state,"on");
    assert.equal(find("coaster").motion,"floor");assert.equal(find("straw").motion,"attach");
    assert.ok(map.comparison.heightRatio>0);
    const actual=find("slice").effectivePose;
    assert.equal(actual.heightPct,find("glass").localPose.scalePct);
    assert.equal(actual.distorted,false);assert.equal(actual.mirror,false);
    assert.equal(find("straw").effectivePose.angleDeg,find("straw").localPose.angleDeg);
    for(const key of ["glass","slice","straw","lemons","boat","coaster","wake"]){
      assert.ok(find(key).measurement.inFrame>.98,name+" clipped "+key);
    }
    await click("#composeTab");await measured();
  }
  await save("#pack","plans.draw.json");
  const file=JSON.parse(readFileSync(join(out,"plans.draw.json"),"utf8"));
  assert.equal(file.kept.length,3);
  const was=await poses();
  await click("#mediaTab");await click('#mediaChoices [data-medium="wood"]');
  const ink=await poses();was.forEach((m,i)=>close(m,ink[i]));
  await click("#composeTab");await measured();await click("#comparePlans");await plans();
  assert.equal(await p.locator("#planSheet button:last-child b").innerText(),"原始摆法");
  await shot("plans-wood");await click("#planSheet button:last-child");await measured();
  (await poses()).forEach(m=>close(m,zero));
  await click("#undo");await measured();(await poses()).forEach((m,i)=>close(m,was[i]));
  await click('#versions [data-index="original"]');await measured();
  await range("poseScale",81);await range("poseAngle",-13);await measured();
  const [cup,slice,straw,mat,shade,boat]=await poses();
  close(anchor(cup,798,641),[798,641]);close(cup,slice);close(cup,straw);close(mat,shade);
  close(mat.slice(0,4),[.81,0,0,.81]);close(anchor(mat,798,641),[798,641]);close(boat,zero);
  await click("#guideOn");await click("#distort");await range("poseWidth",79);await range("poseLean",11);
  await click("#poseFlip");await measured();
  const tilted=await poses();
  close(tilted[0],tilted[1]);close(tilted[0],tilted[2]);close(tilted[3].slice(0,4),[.81*.79,0,0,.81],.001);
  assert.ok(tilted[0][0]<0&&tilted[3][0]>0);
  await shot("deform");await save("#export","pose.png");await save("#pack","pose.draw.json");
  await click("#guideOn");await save("#export","pose-no-guides.png");
  await p.selectOption("#poseObject","layer-slice");await measured();
  assert.equal(await p.inputValue("#poseScale"),"100");
  assert.match(await p.innerText("#poseEffect"),/宽 64% · 高 81% · 转角 -13° · 斜切 11° · 已翻转/);
  assert.match(await p.innerText("#pivotReadout"),/已变形/);
  await p.selectOption("#poseObject","layer-coaster");await measured();
  assert.match(await p.innerText("#poseEffect"),/宽 64% · 高 81% · 转角 0°$/);
  await p.selectOption("#poseObject","layer-glass");await measured();
  assert.ok(readFileSync(join(out,"pose.png")).equals(readFileSync(join(out,"pose-no-guides.png"))));
  await click("#distort");assert.equal(await p.inputValue("#poseWidth"),"100");
  await click("#resetPose");await measured();(await poses()).forEach(m=>close(m,zero));
  await loadFile(join(out,"pose.draw.json"));await save("#export","pose-reopened.png");
  assert.ok(readFileSync(join(out,"pose.png")).equals(readFileSync(join(out,"pose-reopened.png"))));
  await click("#detailEdit");await range("scale",87);const detail=await poses();close(detail[0],detail[2]);
  await click("#pieces");await spatial();await click('[data-piece="layer-slice"]');await p.selectOption("#motion","move");await spatial();
  await click('[data-piece="layer-glass"]');await click("#composeTab");await range("poseAngle",6);
  const moved=await poses();close(detail[1],moved[1]);close(moved[0],moved[2]);
  assert.ok(Math.abs(moved[0][1]-detail[0][1])>.05);
  const broken=JSON.parse(readFileSync(join(out,"pose.draw.json"),"utf8"));
  broken.draft.edits["layer-slice"].carry=[1,2,2,4,0,0];
  writeFileSync(join(out,"invalid-pose.draw.json"),JSON.stringify(broken));
  await loadFile(join(out,"invalid-pose.draw.json"));
  await p.waitForFunction(()=>document.querySelector("#info").textContent.includes("变换无效"));
  close((await poses())[0],moved[0]);
  // Non-identity parent coordinates, an intentionally empty space inside a frame
  // and a custom multi-hop assembly. Never infer a collision from the boxes.
  const source='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 400" data-focus="panel">'+
    '<g data-layer="true" id="panel" transform="translate(100 80)" data-pivot="120 120"><path fill-rule="evenodd" d="M0 0H240V240H0ZM25 25V215H215V25Z"/></g>'+
    '<g data-layer="true" id="pin" transform="translate(60 38)" data-follow="panel" data-follow-mode="attach"><circle cx="55" cy="56" r="12"/></g>'+
    '<g data-layer="true" id="cover" data-follow="pin" data-follow-mode="attach"><circle cx="115" cy="94" r="5"/></g>'+
    '<g data-layer="true" id="dot"><circle cx="220" cy="200" r="42"/></g></svg>';
  writeFileSync(join(out,"custom-pose.svg"),source);await loadFile(join(out,"custom-pose.svg"));
  await click("#composeTab");await p.selectOption("#posePeer","dot");await measured();
  assert.equal(await p.innerText("#pairKind"),"间距 / 画宽");assert.ok(await distance()>7);
  await click("#comparePlans");await plans();await shot("generic-plans");await click("#planProof .dismiss");
  await range("poseAngle",42);await range("poseScale",126);await measured();
  const [main,pin,cap,dot]=await poses(["panel","pin","cover","dot"]);
  await p.selectOption("#poseObject","cover");await measured();
  assert.match(await p.innerText("#poseEffect"),/等比 126% · 转角 42°$/);
  await p.selectOption("#poseObject","panel");await measured();
  close(anchor(main,120,120),[220,200]);close(anchor(main,15,14),anchor(pin,55,56));close(anchor(pin,55,56),anchor(cap,115,94));close(dot,zero);
  await click("#resetPose");await p.selectOption("#poseObject","dot");await measured();
  await p.selectOption("#posePeer","panel");await range("poseScale",280);await measured();
  assert.equal(await p.innerText("#pairKind"),"后层重叠");assert.ok(await distance()>1);
  await loadFile(join(out,"linked.draw.json"));await click("#pieces");await spatial();
  for(const id of ["nameplate-panel","nameplate-text"]){
    await click('[data-piece="layer-'+id+'"]');await p.selectOption("#motion","attach");await spatial();
  }
  await click('[data-piece="layer-cat-npc"]');await click("#composeTab");await range("poseScale",115);await measured();
  const raster=await poses(["layer-cat-npc","layer-nameplate-panel","layer-nameplate-text","layer-dialogue-panel"]);
  close(raster[0],raster[1]);close(raster[0],raster[2]);close(raster[3],zero);
  await save("#pack","raster-poses.draw.json");await loadFile(join(out,"raster-poses.draw.json"));
  await click("#pieces");await spatial();await click('[data-piece="layer-nameplate-text"]');assert.equal(await p.inputValue("#motion"),"attach");
  console.log("Compositions, relative shape masks, marked pivots, pose inheritance, floor orientation, reversible distortion, PNG links and reload passed");
}
async function checkMatter(){
  await p.context().close();p=await studioPage(true);
  const waitMat=()=>p.waitForSelector('#matterDesk[open][data-state="ready"]');
  const compose=()=>p.waitForSelector('#composePanel[data-state="ready"]');
  const material=async()=>{await click("#matterTab");await waitMat();};
  const set=async(id,n)=>{await range(id,n);await waitMat();};
  const apply=async()=>{await click("#useMatter");await compose();};
  const shotView=async name=>{
    await p.mouse.move(1,1);
    await p.screenshot({path:join(out,name+".png")});
  };
  const png=name=>readFileSync(join(out,name+".png"));
  await p.goto(pathToFileURL(offline).href+"#melt");await waitMat();
  assert.equal(await p.inputValue("#matterObject"),"star-form");
  await shotView("matter-desktop");
  for(const width of [320,390,768,860,1024]){
    await size(width);
    assert.ok(await p.evaluate(()=>{
      const d=document.querySelector("#matterDesk");
      return d.clientWidth+1>=d.scrollWidth&&[...d.querySelectorAll("button,select,input")].every(n=>{
        const a=n.getBoundingClientRect(),b=d.getBoundingClientRect();
        return a.left>=b.left-1&&a.right<=b.right+1;
      });
    }),"material panel overflow at "+width);
    if(width===390)await shotView("matter-phone");
  }
  await size(1366);
  await click("#playMatter");await p.waitForFunction(()=>Number(document.querySelector("#melt").value)>9);
  await click("#playMatter");await waitMat();
  const stopped=await p.inputValue("#melt");await p.waitForTimeout(300);
  assert.equal(await p.inputValue("#melt"),stopped);
  await click("#matterCompare");await waitMat();assert.ok(await p.isDisabled("#useMatter"));
  await click("#matterDesk .dismiss");
  assert.equal(await attr("star-form","data-finish"),null);
  await click("#composeTab");await compose();assert.ok(await p.isHidden("#poseAlert"));
  await range("poseScale",270);await compose();assert.match(await p.innerText("#poseAdvice"),/偏大/);await shotView("matter-large");
  await click("#suitSize");await compose();assert.ok(await p.isHidden("#poseAlert"));
  await range("poseScale",11);await compose();assert.match(await p.innerText("#poseAdvice"),/偏小/);await shotView("matter-small");
  await click("#restoreSize");await compose();assert.equal(await p.inputValue("#poseScale"),"100");
  await range("poseAngle",20);await click("#poseFlip");await compose();
  assert.ok(await p.isHidden("#poseAlert"),"rotation and reflection must not be treated as stretch");
  await click("#distort");await range("poseWidth",65);await range("poseLean",24);await compose();
  assert.match(await p.innerText("#poseAdvice"),/拉伸/);await shotView("matter-stretch");
  await click("#restoreRatio");await compose();assert.equal(await p.inputValue("#poseAngle"),"20");
  assert.equal(await p.getAttribute("#poseFlip","aria-pressed"),"true");assert.ok(await p.isHidden("#poseAlert"));
  await click("#resetPose");await compose();
  for(const [kind,melt,name] of [["silver",0,"solid"],["silver",42,"flow"],["ice",42,"ice"],["gold",42,"gold"],["silver",100,"liquid"]]){
    await material();await click('[data-surface="'+kind+'"]');await waitMat();await set("melt",melt);
    await apply();assert.equal(await attr("star-form","data-finish"),kind);
    assert.equal(await attr("star-plinth","data-finish"),null);
    await save("#export","star-"+name+".png");await click("#keep");
  }
  assert.ok(!png("star-flow").equals(png("star-solid"))&&!png("star-flow").equals(png("star-liquid")));
  assert.ok(!png("star-flow").equals(png("star-ice"))&&!png("star-ice").equals(png("star-gold")));
  await click('#versions [data-index="1"]');await compose();await material();
  await set("twist",-72);await set("bulge",54);await apply();await shotView("matter-warp");
  assert.match(await p.innerText("#poseAdvice"),/旋扭 -72°.*鼓起 54%/);
  await save("#export","star-warp.png");await click("#restoreWarp");await compose();
  await save("#export","star-clear.png");assert.ok(png("star-flow").equals(png("star-clear")));
  await click("#undo");await compose();await save("#pack","star.draw.json");
  await click("#pieces");await p.waitForSelector('#spacePanel[data-state="ready"]');
  await save("#saveMap","star.positions.json");
  const obj=JSON.parse(readFileSync(join(out,"star.positions.json"))).objects.find(o=>o.id==="star-form");
  assert.equal(obj.matter.melt,42);assert.ok(obj.proportions.warp);assert.equal(obj.effectivePose.stretchRatio,1);
  const bundle=JSON.parse(readFileSync(join(out,"star.draw.json")));
  assert.equal(bundle.kept.length,5);assert.ok(!bundle.source.includes("data:image/png"));
  await loadFile(join(out,"star.draw.json"));
  await save("#export","star-reopened.png");assert.ok(png("star-warp").equals(png("star-reopened")));
  // On a cold start localStorage is read before the artboard is visible.
  await p.reload();await waitMat();await click("#matterDesk .dismiss");
  await save("#export","star-reloaded.png");assert.ok(png("star-warp").equals(png("star-reloaded")));
  bundle.draft.matter["star-form"].melt=150;
  writeFileSync(join(out,"star-invalid.draw.json"),JSON.stringify(bundle));
  await loadFile(join(out,"star-invalid.draw.json"));
  await p.waitForFunction(()=>document.querySelector("#info").textContent.includes("材质或扭曲参数无效"));
  assert.equal(await attr("star-form","data-finish"),"silver");
  await loadFile(join(out,"linked.draw.json"));await click("#pieces");
  await p.waitForSelector('#spacePanel[data-state="ready"]');await click('[data-piece="layer-cat-npc"]');
  await material();assert.equal(await p.inputValue("#matterObject"),"layer-cat-npc");
  await click('[data-surface="gold"]');await waitMat();await set("textureMix",0);await apply();await save("#export","cast-smooth.png");
  await material();await set("textureMix",92);await apply();await save("#export","cast-detail.png");
  assert.ok(!png("cast-smooth").equals(png("cast-detail")));
  await click("#undo");await click("#undo");
  assert.equal(await attr("layer-cat-npc","data-finish"),null);
  console.log("Material presets, preview, proportions, independent warp, undo, PNG texture and restored exports passed");
}
async function checkMedia(){
  await p.context().close();
  p=await studioPage(true);
  await p.goto(pathToFileURL(offline).href+"#styles");await ready();
  const pick=key=>click('#mediaChoices [data-medium="'+key+'"]');
  const sheetReady=()=>p.waitForFunction(()=>{
    const images=[...document.querySelectorAll("#mediaSheet img")];
    return document.querySelector("#mediaProof").open&&images.length===4&&images.every(i=>i.complete&&i.naturalWidth>0)
      &&[...document.querySelectorAll("#mediaSheet small")].every(n=>n.textContent.includes("暗部"));
  });
  const offsets=()=>p.locator("#art svg").evaluate(root=>["glass","slice","coaster","shadow","straw","boat"].map(key=>{
    const node=root.getElementById("layer-"+key);
    const m=root.getScreenCTM().inverse().multiply(node.getScreenCTM());
    return [Math.round(m.e),Math.round(m.f)];
  }));
  await sheetReady();
  await shot("media");await click("#monoProof");await shot("media-gray");
  const readings=await p.locator("#mediaSheet img").evaluateAll(imgs=>imgs.map(img=>DailyMedia.measure(img,false)));
  writeFileSync(join(out,"media.json"),JSON.stringify(readings,null,2));
  // Same subject and lighting. These are regression checks on this illustration only.
  assert.ok(readings[2].dark>readings[1].dark+20);
  assert.ok(readings[3].edges>readings[0].edges+3);
  assert.ok(readings[1].edges>readings[0].edges);
  await click("#detailProof");await sheetReady();await shot("media-detail");
  for(const w of [320,390,768,1024]){
    await size(w);
    assert.ok(await p.locator("#mediaProof").evaluate(d=>{
      const r=d.getBoundingClientRect();
      return d.scrollWidth<=d.clientWidth&&[...d.querySelectorAll("img,span,small")].every(n=>{
        const b=n.getBoundingClientRect();return !b.width||b.left>=r.left&&b.right<=r.right;
      });
    }));
    if(w===390)await shot("media-mobile");
  }
  await size(1366);
  await click('#mediaSheet [data-medium="sketch"]');
  await save("#export","sketch.png");
  assert.equal(await attr("layer-glass","data-edition"),"true");
  await click("#undo");assert.equal(await attr("layer-glass","data-edition"),null);
  await save("#export","sea.png");
  await click("#redo");await click("#keep");await pick("wood");await save("#export","wood.png");
  await click("#sideBySide");await click('[data-pick="b"]');
  assert.match(await p.textContent("#pickSummary"),/仅改变画风时.*套色木刻 1 次/);
  await click("#proof .dismiss");await click("#keep");await pick("stained");await click("#keep");
  await save("#export","stained.png");await save("#pack","coast.draw.json");
  const packed=JSON.parse(readFileSync(join(out,"coast.draw.json"),"utf8"));
  assert.deepEqual(packed.kept.map(d=>d.medium),["sketch","wood","stained"]);
  assert.doesNotMatch(JSON.stringify(packed),/daily-picks|monoProof|detailProof/);
  await click('[data-light="glow"]');await click("#sideBySide");
  await p.selectOption("#leftVersion","1");await click('[data-pick="b"]');
  assert.doesNotMatch(await p.textContent("#pickSummary"),/彩绘玻璃 1 次/);
  await click("#proof .dismiss");await click("#undo");
  const scale=(await p.locator("#paper").boundingBox()).width/1200;
  await drag(.66,.63,-110*scale,14*scale);
  const positions=await offsets();
  assert.deepEqual(positions,[[ -110,14],[-110,14],[-110,14],[-110,14],[-110,14],[0,0]]);
  await pick("wood");assert.deepEqual(await offsets(),positions);
  await click("#pieces");await p.waitForSelector('#spacePanel[data-state="ready"]');
  assert.match(await p.innerText("#spaceNote"),/落在日照桌面/);
  await save("#pack","styled-moved.draw.json");await save("#export","styled-moved.png");
  await loadFile(join(out,"styled-moved.draw.json"));assert.deepEqual(await offsets(),positions);
  await save("#export","styled-reopen.png");
  assert.ok(readFileSync(join(out,"styled-moved.png")).equals(readFileSync(join(out,"styled-reopen.png"))));
  await click("#detailEdit");await save("#svgOut","styled-moved.svg");
  assert.match(readFileSync(join(out,"styled-moved.svg"),"utf8"),/data-edition="true"/);
  // A new artist can ship real per-layer drawings, without a built-in ID or file name.
  const editionsFile=await p.evaluate(()=>{
    const raw=new TextDecoder().decode(Uint8Array.from(atob(document.body.dataset.terrace),s=>s.charCodeAt(0)));
    const root=new DOMParser().parseFromString(raw,"image/svg+xml").documentElement;
    for(const key of ["sketch","wood","stained"])root.append(DailyCoast.edition(key).cloneNode(true));
    return new XMLSerializer().serializeToString(root);
  });
  writeFileSync(join(out,"coast-editions.svg"),editionsFile);
  await loadFile(join(out,"coast-editions.svg"));
  await click("#mediaTab");
  for(const key of ["sketch","wood","stained"]){
    await pick(key);await save("#export","embedded-"+key+".png");
    assert.ok(readFileSync(join(out,key+".png")).equals(readFileSync(join(out,"embedded-"+key+".png"))),"Embedded differs: "+key);
  }
  await click("#detailEdit");await save("#svgOut","embedded-export.svg");
  assert.doesNotMatch(readFileSync(join(out,"embedded-export.svg"),"utf8"),/data-daily-medium=/);
  const custom='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300">'+
    '<g id="sail" data-layer="true"><rect id="cloth" width="350" height="290"/></g>'+
    ["sketch","wood","stained"].map((k,i)=>'<defs data-daily-medium="'+k+'"><g data-for="sail"><circle r="'+(40+i*20)+'" cx="220" cy="145"/></g></defs>').join("")+'</svg>';
  writeFileSync(join(out,"custom.svg"),custom);await loadFile(join(out,"custom.svg"));await click("#mediaTab");await pick("wood");
  assert.equal(await p.getAttribute("#art #sail circle","r"),"60");
  writeFileSync(join(out,"bad.svg"),custom.replace('data-for="sail"','data-for="absent"'));
  await loadFile(join(out,"bad.svg"));
  await p.waitForFunction(()=>document.querySelector("#info").textContent.includes("顶层物件"));
  assert.equal(await p.getAttribute("#art #sail circle","r"),"60");
  await pick("original");await click("#detailEdit");await p.locator("#art #cloth").click();
  await click('#colors [data-dye="#cf4c32"]');await click("#mediaTab");await pick("sketch");
  assert.equal(await attr("cloth","fill"),"#cf4c32");
  assert.match(await p.innerText("#mediumSource"),/保留已细调/);
  // Imported PNG and winter art use three local processes. Keep both editable.
  await loadFile(join(out,"sea.png"));await click("#mediaTab");await click("#compareMedia");await sheetReady();await shot("media-photo");
  await click("#mediaProof .dismiss");
  for(const key of ["wash","print","offset"]){
    await pick(key);await save("#export","photo-"+key+".png");
    assert.ok(!readFileSync(join(out,"sea.png")).equals(readFileSync(join(out,"photo-"+key+".png"))));
  }
  await click('[data-light="night"]');await save("#pack","photo.draw.json");await save("#export","photo-night.png");
  await loadFile(join(out,"photo.draw.json"));await save("#export","photo-reopen.png");
  assert.ok(readFileSync(join(out,"photo-night.png")).equals(readFileSync(join(out,"photo-reopen.png"))));
  await click("#album");await click("#winter");await confirm();await p.waitForSelector("#art #calico");
  await click("#mediaTab");await click("#compareMedia");await sheetReady();await shot("media-winter");
  await click('#mediaSheet [data-medium="print"]');await click('[data-light="night"]');await shot("media-night");
  console.log("Media, grayscale readings, pose, album, edition SVG, preservation, photos, isolated picks passed");
}
async function checkLetteringAndPicks(){
  // Chrome may share storage between local HTML files, so use a fresh context.
  await p.context().close();
  p=await studioPage(true);
  await p.goto(pathToFileURL(offline).href);await ready();
  const measured=()=>p.waitForSelector('#typeset:is([data-state="ready"],[data-state="warn"])');
  const position=async i=>{await click('[data-placement="'+i+'"]');await measured();};
  const selected=()=>p.locator('#positions [aria-pressed="true"]').getAttribute("data-placement");
  const textTransform=()=>p.locator("#art text").last().getAttribute("transform");
  for(const width of [320,390]){
    await p.setViewportSize({width,height:844});
    for(const selector of ["#frames","#addText","#addSticker"]){
      const b=await p.locator(selector).boundingBox();
      assert.ok(b.x>=0&&b.x+b.width<=width&&b.y>=0&&b.y+b.height<=844,selector+" off screen");
    }
  }
  await p.setViewportSize({width:1366,height:850});
  await click('[data-frame="card"]');await click('[data-light="night"]');await range("intensity",91);
  await click("#addText");await p.fill("#caption","今年的第一场雪");await click('[data-font="kai"]');
  await measured();
  assert.equal(await textTransform(),null,"Preview must not move the caption");
  assert.match(await p.textContent("#readingDetail"),/中 .*靠近小满/);
  assert.equal(await p.locator("#positions [data-best]").getAttribute("data-placement"),"0");
  await position(0);const top=await textTransform();await click("#keep");
  await position(1);const center=await textTransform();assert.notEqual(top,center);
  assert.match(await p.innerText("#legibility"),/靠近小满/);
  await click("#undo");await measured();assert.equal(await textTransform(),top);
  await click("#redo");await measured();assert.equal(await textTransform(),center);
  await click("#keep");await position(2);await click("#keep");
  await position(1);await shot("caption-center");
  await p.setViewportSize({width:390,height:844});
  await position(0);await position(1);assert.equal(await textTransform(),center,"Viewport affected position");
  for(const w of [320,390,768,900]){
    await p.setViewportSize({width:w,height:844});
    await p.evaluate(()=>new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(ok))));
    const ok=await p.evaluate(()=>{
      const box=n=>n.getBoundingClientRect();
      const inside=r=>r.left>=0&&r.right<=innerWidth+.1;
      const controls=["#stage","#versions","#paper","#sideBySide","#keep","#positions"];
      return document.documentElement.scrollWidth<=innerWidth&&controls.every(id=>inside(box(document.querySelector(id))))&&
        [...document.querySelectorAll("#positions button")].every(b=>{
          const caption=box(b.querySelector("span")),thumb=box(b.querySelector("canvas"));
          return inside(caption)&&inside(thumb)&&caption.top>=thumb.bottom-1;
        });
    });
    assert.ok(ok,"Version strip or caption labels overflow at "+w);
    if(w===390)await shot("caption-phone");
  }
  await p.setViewportSize({width:1366,height:850});
  await click("#sideBySide");
  await p.selectOption("#leftVersion","1");await p.selectOption("#rightVersion","1");
  assert.ok(await p.isDisabled('[data-pick="a"]'));
  await p.selectOption("#rightVersion","2");
  await p.setViewportSize({width:390,height:844});
  await p.waitForFunction(()=>[...document.querySelectorAll("#proof img")].every(n=>n.naturalWidth>0&&n.complete));
  const [left,right]=await p.locator("#proof img").evaluateAll(images=>images.map(img=>img.getBoundingClientRect().toJSON()));
  assert.ok(left.right<=right.left&&Math.abs(right.top-left.top)<1&&right.right<=390&&left.width>120,"Mobile portrait comparison");
  await shot("compare-mobile");await click("#blind");
  assert.ok(await p.isHidden("#leftVersion")&&await p.isHidden("#pickHistory"));
  await click('[data-pick="a"]');assert.ok(await p.isVisible("#leftVersion"));
  assert.ok(await p.isDisabled('[data-pick="a"]'));
  await click("#pickHistory summary");assert.match(await p.innerText("#pickSummary"),/仅改变文字位置/);
  await click("#undoPick");assert.equal(await p.innerText("#pickCount"),"(0)");
  await click('[data-pick="both"]');await click("#proof .dismiss");
  await p.setViewportSize({width:1366,height:850});
  assert.equal(await textTransform(),center);
  const votes=await p.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith("daily-picks-v1:")).map(k=>localStorage[k]));
  assert.equal(votes.length,1);assert.doesNotMatch(votes[0],/第一场雪|base64/);
  await save("#pack","layout.draw.json");
  const packed=JSON.parse(readFileSync(join(out,"layout.draw.json"),"utf8"));
  assert.deepEqual(Object.keys(packed).sort(),["draft","format","kept","pixelArt","source","title"]);
  assert.equal(packed.kept.length,3);assert.doesNotMatch(JSON.stringify(packed),/"vote"|daily-picks/);
  await p.reload();await ready();await click("#sideBySide");
  assert.equal(await p.innerText("#pickCount"),"(1)");
  await click("#pickHistory summary");await click("#clearPicks");await confirm();
  await p.waitForFunction(()=>document.querySelector("#pickCount").textContent==="(0)");
  await click("#proof .dismiss");
  await loadFile(join(out,"layout.draw.json"));await measured();assert.equal(await selected(),"1");
  await click('[data-light="glow"]');await measured();await click("#sideBySide");
  await p.selectOption("#leftVersion","2");await click('[data-pick="b"]');
  assert.match(await p.textContent("#pickSummary"),/仅改变光色/);
  await click('[data-take="0"]');await measured();
  assert.equal(await p.locator("#versions button").count(),5,"Unsaved version should be kept");
  await position(0);await click("#addText");await measured();
  assert.match(await p.innerText("#legibility"),/重叠/);
  await p.fill("#caption","长标题".repeat(8));await measured();
  assert.match(await p.innerText("#legibility"),/超出画幅/);
  await position(2);assert.doesNotMatch(await p.innerText("#legibility"),/超出画幅/);
  await click("#finishText");assert.ok(await p.isHidden("#letterPanel"));
  for(const fill of ["#273b36","none"]){
    const file=join(out,"ink-"+fill.replace("#","")+".svg");
    writeFileSync(file,'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 640"><rect id="plate" width="960" height="640" fill="'+fill+'"/></svg>');
    await loadFile(file);await click("#addText");await measured();
    assert.equal(await p.locator("#positions [data-best]").count(),0);
    if(fill==="none"){
      assert.match(await p.innerText("#legibility"),/透明/);assert.ok(await p.isHidden("#inkSwap"));
    }else{
      assert.match(await p.innerText("#legibility"),/100%/);
      await click("#inkSwap");await measured();assert.equal(await p.innerText("#legibility"),"低对比笔画 0%");
      await click("#undo");await measured();assert.match(await p.innerText("#legibility"),/100%/);
    }
  }
  console.log("Caption placement, clipping, contrast, responsive strip and local picks passed");
}
try{
  await p.goto(pathToFileURL(offline).href);await ready();
  for(const w of [320,390,600,768,888,1024,1366]){
    await size(w);if([320,390,1024,1366].includes(w))await shot("daily-"+w);
  }
  const pickBook=async(id,target,changes=true)=>{
    await click("#album");await click("#"+id);
    if(changes)await confirm();
    await p.waitForSelector("#art #"+target,{state:"attached"});
    await p.waitForFunction(()=>!document.querySelector("main").inert);
  };
  assert.equal(await p.locator("#art #winter-pet").count(),1);
  assert.equal(await p.locator("#looks img").count(),3);
  await save("#export","winter.png");
  await click('[data-light="night"]');await range("intensity",0);
  await save("#export","zero-light.png");
  assert.ok(readFileSync(join(out,"winter.png")).equals(readFileSync(join(out,"zero-light.png"))),"0% light must preserve the original");
  await click('[data-light="plain"]');
  await drag(.16,.31,26,12);
  assert.equal(await attr("winter-land","transform"),null);
  await click('[data-snow="off"]');await click('#versions [data-index="original"]');
  assert.equal(await p.locator("#versions button").count(),2);
  assert.ok(!await p.locator("aside").evaluate(n=>n.inert));
  await click("#undo");assert.equal(await p.locator("#art #snowfall ellipse").count(),0);
  await click("#redo");assert.ok(await p.locator("#art #snowfall ellipse").count()>0);
  const trail=()=>p.locator("#art #snow-trail use").last().getAttribute("transform");
  const end=await trail();
  await drag(.665,.57,-41,-18);
  assert.equal(await p.inputValue("#target"),"winter-pet");
  assert.notEqual(await trail(),end);await click("#undo");assert.equal(await trail(),end);
  await click("#tracks");assert.equal(await p.locator("#art #snow-trail use").count(),0);
  await click("#undo");assert.equal(await trail(),end);
  await click('[data-snow="off"]');assert.equal(await p.locator("#art #snowfall ellipse").count(),0);
  await click('[data-snow="heavy"]');assert.ok(await p.locator("#art #snowfall ellipse").count()>200);
  await click('[data-wool="#197768"]');
  assert.equal(await attr("winter-scarf","display"),"inline");
  await click('[data-light="night"]');await range("intensity",83);
  await click("#keep");
  await click("#sideBySide");await p.waitForSelector("#proof[open]");
  await p.selectOption("#rightVersion","2");
  await p.waitForFunction(()=>[...document.querySelectorAll("#proof img")].every(n=>n.naturalWidth>0));
  await shot("winter-comparison");await click("#proof .dismiss");
  await click('[data-frame="card"]');await save("#export","winter-card.png");
  await click("#focusView");await p.waitForSelector("#lightbox[open]");await click("#lightbox .dismiss");
  await save("#pack","winter.draw.json");await loadFile(join(out,"winter.draw.json"));
  assert.equal(await p.inputValue("#intensity"),"83");
  await save("#export","winter-reopen.png");
  assert.ok(readFileSync(join(out,"winter-card.png")).equals(readFileSync(join(out,"winter-reopen.png"))),"Winter card exports differ");
  await click('[data-frame="avatar"]');await save("#export","winter-face.png");
  await pickBook("cutout","paper-pet");
  await shot("print");await save("#export","print.png");
  await click('[aria-label="松石绿"]');assert.equal(await attr("scarf","fill"),"#228477");
  await click('[data-frame="avatar"]');await save("#export","print-face.png");
  await click('[data-frame="card"]');await save("#export","print-card.png");
  await pickBook("starter","layer-sea");
  console.log("winter, paper, tracks, preview, proof, portrait, avatar and file roundtrip passed");
  assert.equal(await attr("scarf","fill"),"#cf4c32");
  await save("#export","sea.png");
  await click('[aria-label="松石绿"]');
  await save("#export","green.png");
  assert.equal(await attr("scarf","fill"),"#228477");
  await click("#compare");assert.equal(await attr("scarf","fill"),"#cf4c32");
  await click("#compare");assert.equal(await attr("scarf","fill"),"#228477");
  await click("#keep");
  await p.waitForTimeout(280);
  const seaPreview=await p.locator("#looks img").first().getAttribute("src");
  await click('[data-scene="layer-snow"]');
  await p.waitForFunction(prev=>document.querySelector("#looks img").src!==prev&&document.querySelector("#looks img").naturalWidth>0,seaPreview);
  assert.equal(await attr("layer-snow","display"),"inline");
  await drag(.67,.46,-55,10);
  assert.equal(await p.inputValue("#target"),"layer-cat");
  assert.match(await attr("layer-cat","transform"),/^matrix/);
  await click("#undo");assert.equal(await attr("layer-cat","transform"),"translate(640 477)");
  await click("#redo");
  await click("#detailEdit");await range("scale",93);await range("rotate",-5);
  await click('[data-frame="card"]');await drag(.5,.55,23,2);
  await click("#addText");await p.fill("#caption","小满的冬日");await p.locator("#caption").blur();
  await click('[aria-label="米白"]');await click("#keep");
  await shot("card");await save("#export","card-export.png");await save("#pack","keep.draw.json");await save("#svgOut","card-export.svg");
  const packed=JSON.parse(readFileSync(join(out,"keep.draw.json"),"utf8"));
  assert.equal(packed.kept.length,2);
  assert.equal(packed.draft.frame.kind,"card");
  assert.equal(packed.draft.edits["layer-cat"].scale,93);
  assert.equal(packed.draft.edits["layer-cat"].angle,-5);
  await p.reload();await ready();
  await pickBook("starter","layer-sea");await click("#detailEdit");
  assert.equal(await p.locator("#versions button").count(),3);
  assert.equal(await p.locator("#art text").textContent(),"小满的冬日");
  await click('#versions [data-index="0"]');
  assert.equal(await attr("layer-snow","display"),"none");
  await click('[data-frame="avatar"]');await save("#export","avatar.png");await save("#svgOut","avatar.svg");
  await shot("avatar-shot");
  await click('[data-frame="cover"]');await save("#export","cover.png");
  await loadFile(join(out,"sea.png"));await p.waitForSelector("#art #photo");
  await click("#addText");await p.fill("#caption","日常 & <旅行>");await range("rotate",8);
  await save("#export","photo-with-text.png");await save("#pack","photo.draw.json");
  await loadFile(join(out,"keep.draw.json"));
  await p.waitForSelector("#art #layer-cat");
  assert.equal(await p.locator("#art text").textContent(),"小满的冬日");
  await save("#export","reopened.png");
  assert.ok(readFileSync(join(out,"card-export.png")).equals(readFileSync(join(out,"reopened.png"))),"Card exports differ");
  await click('[data-frame="source"]');
  assert.ok(await p.locator("#art text").evaluate(n=>n.getBBox().y>0));
  async function attach(selector,path){
    const [dialog]=await Promise.all([p.waitForEvent("filechooser"),click(selector)]);
    await dialog.setFiles(path);
    await p.waitForFunction(()=>!document.querySelector("main").inert);
  }
  await attach("#addBackdrop",join(out,"green.png"));
  const photo='#art image[data-attachment="backdrop"]';
  await p.waitForSelector(photo);
  await click("#undo");assert.ok(!await p.locator(photo).isVisible());
  await click("#redo");assert.ok(await p.locator(photo).isVisible());
  await click('[data-scene="layer-sea"]');
  assert.ok(!await p.locator(photo).isVisible());
  await loadFile(join(out,"keep.draw.json"));
  await click('#versions [data-index="0"]');
  assert.equal(await p.locator(photo).count(),0);
  assert.equal(await p.locator("#art text").count(),0);
  // Exercise a transparent 3D handoff when present. Other checkouts use the avatar export.
  const jelly="apps/scene-builder/artifacts/reuse-Y5m0wt/001.png";
  await attach("#addSticker",existsSync(jelly)?jelly:join(out,"avatar.png"));
  const sticker='#art image[data-attachment="sticker"]';
  await p.waitForSelector(sticker);
  await drag(.38,.4,10,85);
  assert.match(await p.locator(sticker).getAttribute("transform"),/^matrix/);
  await click("#removeSticker");assert.ok(!await p.locator(sticker).isVisible());
  await click("#undo");assert.ok(await p.locator(sticker).isVisible());
  await click("#keep");
  await save("#export","collage.png");
  await save("#pack","collage.draw.json");
  await loadFile(join(out,"collage.draw.json"));
  assert.ok(await p.locator(sticker).isVisible());
  await save("#export","collage-reopened.png");
  assert.ok(readFileSync(join(out,"collage.png")).equals(readFileSync(join(out,"collage-reopened.png"))),"Collage exports differ");
  console.log("offline, crop, undo, image, label, save and reload passed");

  const linked=await serve("travel-cat");
  const source=join(out,"travel-cat","artwork.svg");
  const original=readFileSync(source);
  await p.goto(linked);await ready();await shot("linked");
  await click('[aria-label="丁香紫"]');
  await click('[data-scene="layer-canal"]');
  await click("#apply");
  await p.waitForSelector("#check[open]");assert.deepEqual(readFileSync(source),original);
  await confirm();await p.waitForFunction(()=>!document.querySelector("main").inert);
  assert.equal(await attr("scarf","fill"),"#905894");
  assert.match(readFileSync(source,"utf8"),/fill="#905894"/);
  await click("#previous");await confirm();await p.waitForFunction(()=>!document.querySelector("main").inert);
  assert.deepEqual(readFileSync(source),original);
  assert.equal(await attr("scarf","fill"),"#cf4c32");
  await p.goto(new URL("./",linked).href);await p.waitForSelector("#svgMount svg");await shot("guided");
  assert.ok(await p.locator(".daily-link").isVisible());
  for(const w of [320,390,720,895,1024,1280]){
    await p.setViewportSize({width:w,height:850});
    await p.screenshot({path:join(out,"guided-"+w+".png")});
    const dimensions=await p.evaluate(()=>[document.querySelector("header").scrollWidth,document.body.scrollWidth]);
    console.log("guided",w,dimensions);
    assert.ok(dimensions.every(n=>n<=w));
  }
  await p.setViewportSize({width:1366,height:850});
  await p.goto(await serve("canal-evening"));await ready();
  await click('[aria-label="姜黄"]');await click("#apply");await confirm();
  await p.waitForFunction(()=>!document.querySelector("main").inert);
  assert.equal(await attr("boat-cabin","fill"),"#e59c21");
  await p.selectOption("#target","editorial-caption");
  await p.fill("#caption","CANAL");await click("#apply");await confirm();
  await p.waitForFunction(()=>!document.querySelector("main").inert);
  assert.equal(await p.locator("#art #editorial-caption").textContent(),"CANAL");
  await shot("canal");
  await p.goto(await serve("cat-cave-npc"));await ready();
  await shot("pixel");
  assert.equal(await p.locator("#art image").count(),10);
  assert.ok(await p.locator("#apply").isHidden());
  await save("#export","pixel-art.png");
  await p.selectOption("#target","layer-cat-npc");await range("scale",110);
  await save("#pack","pixel.draw.json");
  await pickBook("winter","winter-pet");
  assert.equal(await p.locator("#art #calico").count(),1);
  if(process.argv[4]){
    await click('[data-light="glow"]');
    for(const basename of ["小满的冬日","小满与机械水母"]){
      await loadFile(join(process.argv[4],basename+".draw.json"));
      await save("#export",basename+".png");
      const expected=readFileSync(join(process.argv[4],basename+".png"));
      assert.ok(expected.equals(readFileSync(join(out,basename+".png"))),"Old project changed: "+basename);
    }
    console.log("both old .draw.json examples re-export identical PNG files");
  }
  await checkSpace();
  await checkMedia();
  await checkComposition();
  await checkMatter();
  await checkLetteringAndPicks();
  assert.deepEqual(external,[]);
  assert.deepEqual(errors,[]);
  const summary={sizes,errors,external,offline:true,restored:true,lettering:true,localPicks:true,space:true,media:true,composition:true,matter:true,downloadMs:downloads};
  writeFileSync(join(out,"smoke.json"),JSON.stringify(summary,null,2));
  console.log("all checks passed",summary);
}catch(e){
  console.log("state:",await p.evaluate(()=>[document.querySelector("#info")?.textContent,document.querySelector("#status")?.textContent]));
  await shot("failure");throw e;
}finally{
  for(const s of servers)s.kill();
  await browser.close();
}
