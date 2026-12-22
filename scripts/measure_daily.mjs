// Compare two offline studios with the same inputs, fresh storage and identical viewports.
import { chromium } from "../apps/scene-builder/node_modules/playwright-core/index.mjs";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { strict as assert } from "node:assert";

const [oldFile,newFile,photo]=process.argv.slice(2);
if(!oldFile||!newFile)throw Error("Usage: node scripts/measure_daily.mjs OLD.html NEW.html [PHOTO.png]");
const bin=process.env.CHROME_PATH||["C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"].find(existsSync);
mkdirSync("output",{recursive:true});
const out=mkdtempSync(resolve("output/design-measures-"));
console.log("Evidence:",out);
const browser=await chromium.launch({executablePath:bin,headless:true});
const res=[],err=[];
async function measure(p){
  return p.evaluate(async()=>{
    const q=s=>document.querySelector(s);
    function box(s){
      const {x,y,width,height}=q(s).getBoundingClientRect();
      return [x,y,width,height].map(v=>Math.round(v*10)/10);
    }
    const art=box("#paper"),area=art[2]*art[3]/innerWidth/innerHeight;
    const selected={frames:box("#frames"),addText:box("#addText")};
    // Intersections include clipping by the scrollable desktop sidebar.
    const controls=[...document.querySelectorAll("#frames button,#addText")];
    const fullyShown=await new Promise(ok=>{
      const ratios=new Map();
      const io=new IntersectionObserver(entries=>{
        for(const e of entries)ratios.set(e.target,e.intersectionRatio);
        if(ratios.size===controls.length){
          io.disconnect();ok(controls.every(el=>ratios.get(el)>=.995&&el.offsetWidth>0&&!el.disabled));
        }
      },{threshold:[0,.995,1]});
      controls.forEach(el=>io.observe(el));
    });
    const svg=q("#art").shadowRoot.querySelector("svg");
    const xml=new XMLSerializer().serializeToString(svg);
    const bytes=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(xml));
    const fingerprint=Array.from(new Uint8Array(bytes),v=>v.toString(16).padStart(2,"0")).join("");
    return {w:innerWidth,h:innerHeight,art,area,selected,fullyShown,fingerprint,title:document.title};
  });
}
try{
  for(const [version,file] of Object.entries({old:oldFile,now:newFile})){
    const p=await browser.newPage({viewport:{width:1366,height:850},deviceScaleFactor:1,offline:true});
    p.setDefaultTimeout(12000);
    p.on("pageerror",e=>err.push(e.message.slice(0,150)));
    await p.goto(pathToFileURL(resolve(file)).href);
    await p.waitForSelector("#art svg");
    for(const scene of (photo?["winter","travel","flat"]:["winter","travel"])){
      if(scene==="travel"){await p.click("#album");await p.click("#starter");}
      if(scene==="flat")await p.setInputFiles("#file",resolve(photo));
      await p.waitForSelector("#art #"+({travel:"layer-sea",winter:"winter-pet",flat:"photo"})[scene]);
      await p.waitForFunction(()=>!document.querySelector("main").inert);
      await p.evaluate(()=>document.fonts.ready);
      for(const [width,height] of [[1366,850],[1280,720],[390,844]]){
        await p.setViewportSize({width,height});
        await p.evaluate(()=>{document.scrollingElement.scrollTop=0;document.querySelector("aside").scrollTop=0;});
        await p.mouse.move(5,4);await p.waitForTimeout(440);
        const s={version,scene,...await measure(p)};
        res.push(s);
        console.log(version,scene,width,(s.area*100).toFixed(1)+"%",s.selected.frames[1],s.selected.addText[1],s.fullyShown);
        await p.screenshot({path:join(out,scene+"-"+version+"-"+width+".png")});
        if(version==="now"){
          const other=res.find(x=>x.version==="old"&&x.scene===scene&&x.w===width);
          assert.equal(s.fingerprint,other.fingerprint,"The two studios rendered different SVGs");
        }
      }
    }
    await p.close();
  }
  assert.deepEqual(err,[]);
}finally{
  writeFileSync(join(out,"layout.json"),JSON.stringify({res,err},null,2));
  await browser.close();
}
