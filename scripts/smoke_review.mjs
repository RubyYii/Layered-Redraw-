// Usage: node scripts/smoke_review.mjs <built folder> <new output folder>
import {chromium} from "../apps/scene-builder/node_modules/playwright-core/index.mjs";
import {existsSync, readFileSync, writeFileSync, mkdirSync} from "node:fs";
import {join,resolve} from "node:path";
import {pathToFileURL} from "node:url";
import {strict as assert} from "node:assert";
import {runInNewContext} from "node:vm";
const root=resolve(process.argv[2]||"output/review"),dir=resolve(process.argv[3]||join(root,"qa"));
mkdirSync(dir,{recursive:true});
const M=runInNewContext(readFileSync("skills/redraw-in-layers/assets/editor/daily-review-core.js","utf8")+";ReviewMath");
const measured=M.judge(0,14,{min:8});
assert.equal(measured.delta,14);assert.equal(measured.progress,8);assert.equal(measured.relative,null);
assert.equal(M.judge(72,66,{min:64}).progress,0);assert.equal(M.judge(72,66,{min:70}).progress,-4);
assert.equal(M.judge(1.7,1.3,{min:1,max:1.6}).state,"达标");
assert.equal(M.judge(0,null,{min:1}).state,"未测");
assert.throws(()=>M.judge(0,1,{min:60,max:30}));
const test=(arr)=>M.sample({width:2,height:2,data:new Uint8Array(arr.flatMap(v=>[v,v,v,255]))});
const zero=test([0,0,0,0]),known=test([0,15,16,255]);
assert.equal(M.region(zero,known).rate,50);assert.equal(M.region(zero,known,[0,0,1,.5]).rate,0);
assert.equal(M.region(zero,known,[0,.5,1,1]).rate,100);assert.equal(M.stats(known).edges,50);
assert.equal(M.stats(known).dark,75);assert.equal(M.tally([],"single").delta,null);
// The only edge in a two-pixel image splits its contribution evenly.
const strip=M.profile({w:2,h:1,gray:new Uint8Array([0,64])});
assert.equal(strip.measure([0,0,.5,1]).share,50);
assert.equal(strip.measure([.5,0,1,1]).concentration,1);
assert.equal(strip.measure(M.full).energy,64);
assert.equal(M.profile(zero).measure(M.full).share,null);
assert.equal(M.profile({w:1,h:1,gray:new Uint8Array(1)}).edges[1],null);
assert.equal(M.compareProfiles(strip,M.profile(zero),[]),null);
assert.equal(M.direction([null,1,0,-1]).reversed,true);
assert.equal(M.direction([null,0,2]).reversed,false);
assert.equal(M.ratings([]).delta,null);
assert.equal(M.ratings([{kind:"simplicity",a:3,b:6},{kind:"simplicity",a:8,b:2}]).delta,3);
assert.equal(M.ratings([{kind:"pair",a:2,b:5}]).n,0);
const synthetic=M.profile(known);
assert.equal(synthetic.edges[1],50);
const quarters=[[0,0,.5,.5],[.5,0,1,.5],[0,.5,.5,1],[.5,.5,1,1]];
const layerBox={x:20,y:10,width:20,height:30};
assert.deepEqual([...M.layerFrame({left:layerBox,right:{...layerBox,x:95}})],[.1,0,1,.25]);
assert.equal(M.layerFrame({left:layerBox,right:{}}),null);
assert.equal(M.layerFrame({left:layerBox,right:{...layerBox,x:150}}),null);
assert.ok(Math.abs(quarters.reduce((sum,z)=>sum+synthetic.measure(z).share,0)-100)<1e-8);
const bin=process.env.CHROME_PATH||["C:/Program Files/Google/Chrome/Application/chrome.exe","C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"].find(existsSync);
const browser=await chromium.launch({executablePath:bin,headless:true});
const p=await browser.newPage({offline:true,viewport:{width:1440,height:950},acceptDownloads:true});
p.setDefaultTimeout(16000);
const errors=[],requests=[];
p.on("pageerror",e=>errors.push(e.message));
p.on("request",r=>{if(/^https?:/.test(r.url()))requests.push(r.url())});
const $=s=>p.locator(s),click=s=>$(s).click(),set=(s,v)=>$(s).fill(v);
const shot=async n=>{await p.mouse.move(2,1);await p.waitForTimeout(140);await p.screenshot({path:join(dir,n+".png")})};
const ready=()=>p.waitForSelector("#dailyReview[data-ready=true]");
const report=async (n,ext="json")=>{
  await click("#dailyReview #export");
  const [file]=await Promise.all([p.waitForEvent("download"),click("#dailyReview #"+ext)]);
  const path=join(dir,n+"."+ext);await file.saveAs(path);
  const s=readFileSync(path,"utf8");return ext==="json"?JSON.parse(s):s;
};
const go=async i=>{
  const key="#cases button:nth-child("+i+")";await click(key);
  await p.waitForSelector(key+'[aria-pressed=true]');
};
const match=async(s,word)=>{await $(s).filter({hasText:word}).waitFor({state:"visible",timeout:2500})};
const see=async(s)=>{await p.waitForSelector(s)};
const okWidth=async()=>assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
const out=[];
try{
  await p.goto(pathToFileURL(join(root,"版本对照.html")).href);await ready();
  await shot("desktop");
  const jobs=["ad","angle","style","story","texture","placement"];
  for(let j=0;j<jobs.length;j++){
    await go(j+1);const data=await report(jobs[j]);out.push(data);
    assert.ok(data.alignedSize&&data.baseline&&data.metrics.length>=4&&data.audience.records.length===0);
    const rows=await report(jobs[j],"csv");assert.ok(rows.includes("上轮 B")&&rows.includes("B−A"));
    if(j===1)await shot("angle");
  }
  assert.equal(out[0].metrics[0].result.delta,14);
  assert.ok(out[1].metrics[0].result.delta<0);assert.ok(out[1].metrics[1].result.delta>0);
  assert.ok(out[2].extra.maskIoU>99);assert.equal(out[2].metrics[0].result.delta,0);
  assert.ok(out[3].regions.find(z=>z.name==="杯中").measurement.rate>2);
  assert.ok(out[5].layers.some(l=>l.id==="layer-glass"&&l.right.height<l.left.height));
  console.log("Six measured examples exported with no audience data.");
  const spot=(j,k,name)=>out[j].design.scales[k].regions.find(z=>z.name===name);
  assert.deepEqual(out[3].design.scales.map(s=>s.width),[1024,320,160]);
  assert.ok(Math.abs(spot(3,0,"杯中").delta-3.77)<.03);
  assert.ok(spot(2,0,"罐体与罐盖").delta<0&&spot(2,2,"罐体与罐盖").delta>0);
  assert.ok(out[5].design.scales.every(s=>s.edges.every(e=>e.relative<0)));
  for(const sample of out){
    assert.equal(sample.design.scales.length,3);
    assert.equal(sample.audience.simplicity.n,0);
    for(const scale of sample.design.scales){
      assert.ok(scale.regions.every(r=>r.a>=0&&r.a<=100&&r.b>=0&&r.b<=100));
      assert.ok(scale.edges.every(e=>e.a>=0&&e.a<=100&&e.b>=0&&e.b<=100));
    }
  }
  await go(3);await match("#spotHint","方向相反");await shot("style-full");
  await click('[data-width="160"]');
  assert.equal(await $("#canvasB").evaluate(cv=>cv.width),160);
  assert.ok(await $("#changeRow").isHidden());await match("#scaleName","160 px");
  await match("#contrastDelta","+");await shot("style-small");
  await click('[data-view="mid"]');
  assert.equal(await $("#canvasA").evaluate(cv=>cv.width),320);
  await click(".checks summary");await shot("style-mid");await click(".checks summary");
  await go(4);await match("#spotHint","上升");await match("#edgeHint","变密");
  await match("#edgeDelta","个百分点");assert.ok(!(await $("#edgeDelta").innerText()).includes("%"));
  await $("#outline").uncheck();await shot("clean");await $("#outline").check();
  await click('[data-view="small"]');await click("#pin");await go(4);
  await $("#region").selectOption("0");await click("#previous");await match("#priorDesign","上轮 B");
  assert.equal(await $("#region").inputValue(),"2");
  assert.equal(await $("#canvasB").evaluate(cv=>cv.width),160);
  for(const width of [320,390,768,1024]){
    await p.setViewportSize({width,height:844});await okWidth();
    await click('[data-view="side"]');
    await click('[data-view="small"]');
    if(width===390)await shot("overview-phone");
  }
  await p.setViewportSize({width:1440,height:940});
  await click("#metricsTab");assert.equal(await $("#canvasB").evaluate(cv=>cv.width),1024);
  console.log("Contrast share, reversal warnings, displayed width and checkpoint restoration passed.");
  await go(1);await click('[data-metric="height"]');await set("#min","70");await click("#setGoal");await match("#state","偏离");
  await set("#max","65");await click("#setGoal");await match("#decision","不能大于");
  await click("#clear");await match("#state","观察");
  await click('[data-metric="ink"]');await click("#focus");await shot("zoom");await click("#focus");
  await click("#pin");await go(2);await click("#previous");await match("#log","基线 A 不同");
  await click("#pin");await go(3);await click("#previous");await match("#priorValue","上轮 B");
  const withPrior=await report("history-check");
  assert.ok(withPrior.metrics[0].previous.delta>0);
  await go(4);await $("#region").selectOption("2");await click('[data-view="diff"]');await shot('diff');
  await click('[data-view="small"]');assert.ok((await $("#canvasA").boundingBox()).width<=161);
  await go(6);await click("#metricsTab");await $("#layer").selectOption("layer-straw");await match('#measureName','整层可见');
  await $("#region").selectOption("frame-0");await match("#subjectTitle","柠檬");await match("#caption","框内背景");
  await $("#region").selectOption("frame-0");assert.equal(await $("#region > option").count(),2);
  await click("#delete");assert.equal(await $("#region > option").count(),1);
  await click("#metricsTab");
  for(const [width,height] of [[320,760],[390,844],[768,925],[1024,768]]){
    await p.setViewportSize({width,height});await okWidth();
    if(width===390)await shot("phone");
  }
  await p.setViewportSize({width:1366,height:850});await go(1);
  const custom=async (a,b,tab)=>{
    await click("#upload");if(a)await p.setInputFiles("#fileA",a);await p.setInputFiles("#fileB",b);await click("#go");
    await see('#cases button:nth-child('+tab+')[aria-pressed=true]');
  };
  const path=name=>join("examples/daily-review",name+".png");
  await custom(path("plain"),path("postcard"),7);
  await click("#draw");
  const rect=await $("#canvasA").boundingBox();
  await p.mouse.move(rect.x+.32*rect.width,rect.y+.28*rect.height);await p.mouse.down();
  await p.mouse.move(rect.x+.47*rect.width,rect.y+.45*rect.height,{steps:4});await p.mouse.up();
  await set("#rname","我的选区");await click("#protected");await click("#addRegion");await match("#state","偏离");
  await click("#pin");await custom(null,path("plain"),8);
  await click("#previous");await match("#log","上轮 B");
  await $("#region").selectOption("1");await match("#priorValue","上轮 B");
  await p.setInputFiles("#priorFile",join(dir,"ad.json"));await match("#log","基线 A 不同");
  await custom(path("ad"),path("ink"),9);
  await p.setInputFiles("#priorFile",join(dir,"angle.json"));await match("#log","沿用");
  const legacy={...out[1]};delete legacy.design;legacy.selectedRegion="罐体与罐盖";
  await $("#region").selectOption("0");
  await p.setInputFiles("#priorFile",{name:"prior-v1.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(legacy))});
  await p.waitForFunction(()=>document.querySelector("#dailyReview").shadowRoot.querySelector("#region").value==="1");
  await click("#overviewTab");assert.ok(await $("#priorDesign").isHidden());
  await custom(path("ad"),path("plain"),10);assert.ok(await $('[data-view="diff"]').isDisabled());
  console.log("Goal reversal, custom crops, mismatched sizes and history guards passed.");
  // Simulation of the control flow only. No simulated answers go in an exported example.
  await click("#overviewTab");await see("#scaleError");assert.ok(await $("#scaleBody").isHidden());
  await go(3);await $("#firstOnly").check();await click("#openTest");const choose=label=>$("#testBody").getByRole("button",{name:label,exact:true}).click();
  for(const answer of ["符合","未提到"]){
    await choose("看一张 · 3 秒");await see("#testBody img");
    assert.ok(!await $("#testBody").innerText());await choose("记录回答");await choose(answer);
  }
  await choose("并排选一张");await choose("相当");await choose("返回对照");
  await match("#scores","个百分点");await match("#wins","相当 1");
  await match("#scores","3 秒首提");assert.ok(await $("#firstOnly").isDisabled());
  for(let i=0;i<3;i++)await click("#undo");await match("#scores","尚无记录");
  assert.ok(await $("#question").isEnabled());
  assert.ok(await $("#firstOnly").isEnabled());
  await click("#overviewTab");await click("#rateNow");await see(".rating");
  assert.ok(await $("#saveRatings").isDisabled());
  await shot("ratings");
  await p.setViewportSize({width:320,height:780});await shot("ratings-phone");
  assert.ok(await $("#test").evaluate(n=>n.scrollWidth<=n.clientWidth+1));
  assert.equal(await $("#testBody .ratePair img").count(),2);
  await $(".rating").first().getByRole("button",{name:"2",exact:true}).click();
  assert.ok(await $("#saveRatings").isDisabled());
  await $(".rating").last().getByRole("button",{name:"6",exact:true}).click();
  await click("#saveRatings");await choose("返回对照");await match("#simplicityScores","1 对评分");
  await p.setViewportSize({width:1366,height:850});
  const sim=await report("simulated-rating-test");
  const entry=sim.audience.records.at(-1),summary=sim.audience.simplicity;
  assert.equal(summary.delta,entry.left==="a"?4:-4);
  assert.equal(summary.distribution[0][entry.a-1],1);
  assert.equal(summary.distribution[1][entry.b-1],1);
  assert.equal(sim.audience.pair.n,0);assert.equal(sim.audience.single.n,0);
  await click("#undo");await match("#simplicityScores","尚无成对评分");
  await click("#rateNow");await choose("作废");await choose("返回对照");await match("#simplicityScores","尚无成对评分");
  console.log("Simulated blind presentation and undo passed.");
  await p.goto(pathToFileURL(join(root,"打开日常画室.html")).href+"#melt");
  await see("#matterDesk[open][data-state=ready]");await click("#useMatter");await see('#composePanel[data-state="ready"]');
  await click("#sideBySide");await click("#blind");assert.ok(await $("#reviewChanges").isHidden());await click("#blind");
  await $("#leftVersion").selectOption("0");await $("#rightVersion").selectOption("1");await click("#reviewChanges");await ready();
  await shot("editor-overview");await click("#dailyReview #metricsTab");await shot("editor");const m=await report("star");
  assert.equal(m.design.scales.length,3);assert.equal(m.audience.simplicity.n,0);
  const sb=m.regions.find(r=>r.id===m.design.region);
  assert.equal(sb.fromLayer,"star-form");assert.ok(sb.rect[2]>sb.rect[0]);
  assert.ok(m.design.scales.every(s=>s.regions[0].a>=0&&s.regions[0].b>=0));
  const layer=m.layers.find(o=>o.id==="star-form");
  assert.equal(layer.left.melt,0);assert.equal(layer.right.melt,42);assert.equal(layer.right.stretch,1);
  await click("#dailyReview #close");await see('#proof[open]');assert.equal(await $("#rightVersion").inputValue(),"1");
  await p.setViewportSize({width:320,height:780});await click("#reviewChanges");await ready();
  assert.ok(await $("#dailyReview").evaluate(n=>n.parentElement.scrollWidth<=n.parentElement.clientWidth+1));
  await click("#dailyReview #close");await click("#proof .dismiss");
  assert.equal(await $("#art #star-form").getAttribute("data-finish"),"silver");
  let testedTargets=0;
  if(existsSync(join(root,"机位取舍.html"))){
    const {samples,selected}=JSON.parse(readFileSync(join(root,"sweep.json"),"utf8"));
    assert.equal(samples.length,47);
    for(const i of [1,2])assert.equal(out[i].metrics[0].limits.min,Math.ceil(samples[13].brand*.95));
    await p.setViewportSize({width:1220,height:940});
    await p.goto(pathToFileURL(join(root,"机位取舍.html")).href);
    assert.equal(await $("#best strong").innerText(),selected+"°");
    await shot("sweep");await $("#pad").check();await shot("sweep-pad");
    for(const width of [390,320]){
      await p.setViewportSize({width,height:780});await okWidth();await shot("sweep-"+width);
    }
    const results=await p.evaluate(()=>{
      const ratio=document.querySelector("#ratio"),pad=document.querySelector("#pad"),rows=[];
      for(const check of [false,true]){
        pad.checked=check;
        for(let percent=70;percent<=100;percent+=.5){
          ratio.value=percent;ratio.dispatchEvent(new Event("input"));
          rows.push([percent,check,parseInt(document.querySelector("#best strong").textContent,10)]);
        }
      }
      return rows;
    });
    for(const [percent,margin,angle] of results){
      const min=samples[13].brand*percent/100;
      const allowed=samples.filter(s=>s.brand>=min&&(!margin||
        (samples[s.angle-1]?.brand>=min&&samples[s.angle+1]?.brand>=min)));
      assert.ok(allowed.some(s=>s.angle===angle));
      assert.equal(samples[angle].lid,Math.max(...allowed.map(s=>s.lid)));
      testedTargets++;
    }
    assert.equal(testedTargets,122);
    console.log("47 angles checked against 122 choices of threshold and margin.");
  }
  assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);
  writeFileSync(join(dir,"ok.json"),JSON.stringify({examples:jobs,errors,requests,simulatedControlsOnly:true,editor:true,testedTargets},null,2));
  console.log("Embedded composition, non-destructive comparison and offline checks passed.");
}catch(e){console.error(errors);await shot("failure");throw e}finally{await browser.close()}
