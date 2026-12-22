const DailyReview=(()=>{
"use strict";
const markup=`<div id="shell">
<header>
<div class="brand"><svg width="35" height="32" viewBox="0 0 36 32"><path fill="#20635c" d="M1 7q9 0 16 6v14Q10 22 1 22zm34 0q-9 0-16 6v14q7-5 16-5z"/><path stroke="#fff9ee" fill="none" stroke-width="1.7" d="M1 17q8 0 16 5m18-5q-8 0-16 5"/><circle cx="18" cy="5.6" r="5" fill="#da6534"/></svg><b>叠绘</b><span>版本对照</span></div>
<div class="actions"><button id="upload">＋ 比较自己的图</button><button id="export" class="green">导出记录 ↓</button><button id="close" aria-label="返回选稿">返回选稿</button></div>
</header>
<nav id="cases"></nav>
<main>
<div class="intro"><h1 id="heading"></h1><p id="brief"></p></div>
<div id="alert" role="status"></div>
<div class="grid">
  <article>
    <div class="topline">
      <div id="views" class="seg"><button data-view="side">并排</button><button data-view="mid">320 px</button><button data-view="small">160 px</button><button data-view="diff">差异图</button></div>
      <div class="actions"><button id="focus">放大局部</button><button id="draw">框选区域</button></div>
    </div>
    <div id="zoneLine" class="row gap"><label for="region">观察范围</label><select id="region"></select><label id="showOutline"><input type="checkbox" id="outline" checked>框线</label><button id="delete" class="flat">移除选框</button></div>
    <div id="pair">
      <figure><figcaption><b>A</b><span id="nameA"></span></figcaption><canvas id="canvasA" role="img" aria-label="基线版本"></canvas></figure>
      <figure><figcaption><b>B</b><span id="nameB"></span></figcaption><canvas id="canvasB" role="img" aria-label="比较版本"></canvas></figure>
    </div>
    <div class="legend"><span id="caption"></span><span id="dims"></span></div>
    <div id="changeRow" class="row gap changes"><span id="changeText"></span><label>改动阈值 <select id="threshold"><option>8</option><option selected>16</option><option>32</option><option>48</option></select></label></div>
    <div id="newRegion" hidden>
      <input id="rname" placeholder="如 品牌字" maxlength="24" aria-label="区域名"><label><input id="protected" type="checkbox"> 保护这块</label>
      <button id="addRegion" class="green">保留选框</button><button id="cancelDraw">取消</button>
    </div>
    <div class="history"><div class="row gap">
      <button id="pin">记下本轮</button><button id="previous" hidden>沿用上轮</button><button id="history" class="flat">读入上轮 JSON</button>
      <input id="priorFile" type="file" accept=".json,application/json" hidden>
    </div><p class="muted" id="log"></p></div>
  </article>
  <aside>
    <div class="spread panetop">
      <div class="seg" aria-label="对照方式"><button id="overviewTab" aria-controls="overview" aria-pressed="true">简洁与重点</button><button id="metricsTab" aria-controls="metrics" aria-pressed="false">逐项变化</button></div>
      <button class="flat" id="blind">观众盲看 →</button>
    </div>
    <div id="overview">
      <p class="scaleError" id="scaleError" hidden>请先对齐两张图的宽高比。仍可看逐项读数或请观众盲看。</p>
      <div id="scaleBody">
        <div class="reportBlock">
          <div class="spread"><h2 id="subjectTitle"></h2><span class="sizeTag" id="scaleName"></span></div>
          <div id="noSubject"><p class="muted">要让观众先看哪里？框住这块位置，看看明暗对比有没有集中到这里。</p><button id="markSubject">在图上框选重点</button></div>
          <div id="subjectBody">
            <div class="bigDelta"><strong id="contrastDelta"></strong><span>明暗对比份额</span></div>
            <div id="spotBase" class="smallText"></div>
            <div class="scaleGrid scaleHead"><span>点宽度切换</span><span>A</span><span>B</span><span>差值</span><span>百分点</span></div>
            <div id="scaleRows"></div>
            <p id="spotHint" class="finding"></p>
          </div>
        </div>
        <div class="reportBlock">
          <div class="spread"><h2>全图细节有多密？</h2><span class="sizeTag">强边密度</span></div>
          <div class="bigDelta"><strong id="edgeDelta"></strong><span id="edgeValues"></span></div>
          <p id="edgeHint" class="finding"></p>
          <details class="checks"><summary>查看不同尺寸和阈值下的相对变化</summary>
            <div class="edgeGrid scaleHead"><span>宽度</span><span>阈值 32</span><span>48</span><span>64</span></div>
            <div id="edgeRows"></div><p>每格为强边密度相对 A 的变化。A 很小时，相对增幅可能很大。A 为零时只列百分点。主读数采用阈值 48。</p>
          </details>
        </div>
        <p id="priorDesign" class="smallText" hidden></p>
        <div class="nextStep"><p id="nextStep"></p><button id="rateNow" class="flat">请观众评简洁感 →</button></div>
      </div>
    </div>
    <div id="metrics" hidden>
    <p class="smallText" id="baseNote"></p>
    <div id="layerBar" class="row gap"><label for="layer">对照图层</label><select id="layer"></select></div>
    <div id="layerHint" class="muted"></div>
    <div class="cols tablehead"><span>点项目调目标</span><span>A</span><span>B</span><span>B − A</span></div>
    <div id="readings"></div><button id="more" class="flat"></button>
    <div id="detail">
      <div class="spread"><h3 id="measureName"></h3><span id="state"></span></div>
      <div id="math"></div>
      <p id="priorValue" hidden></p>
      <p id="help"></p>
      <div class="limits">
        <label>下限 <input id="min" type="number" step="any" placeholder="不限"></label>
        <label>上限 <input id="max" type="number" step="any" placeholder="不限"></label>
        <button id="setGoal">设目标</button><button id="clear" class="flat">只观察</button>
      </div>
      <p id="decision"></p>
    </div>
    <p class="muted note">目标为本例假设，可自己修改。绿色表示更近，棕色表示更远，灰色只记变化。比例相减用百分点。</p>
    </div>
  </aside>
</div>
<section id="audience">
  <div class="spread"><h2>观众怎么理解这张图？</h2><button id="openTest">开始盲看</button></div>
  <div class="row gap"><label for="question">判定题</label><input id="question" maxlength="110"><button id="undo">撤回上次记录</button></div>
  <label><input id="firstOnly" type="checkbox"> 只按观众最先提到的内容判定</label>
  <p id="scores"></p><p id="simplicityScores"></p><p id="wins"></p>
  <p class="muted">每位新观众先做一次单图测试。首提指口头回答的第一项，无法判断眼睛先看哪里。简洁感另用 1 到 7 分成对打分。记录次数不代表独立人数。关闭前请导出，当前记录仅在本次对照中保留。</p>
</section>
<details><summary>取样方法、数据来源与适用范围</summary>
<p id="source"></p>
<p>各宽度分别取样。每对相邻像素的灰度绝对差平分给两个像素。将框内分量之和除以全图总量得到明暗对比份额。份额除以框的面积占比，得到相对全图平均的倍数。全图灰度一致时无法计算份额。各框可能重叠，份额不宜相加。框线不参与计算。按图层定位会将两版图层的位置包在同一个矩形内，包含框内的背景和其他物件。若图层缺失、完全出框或覆盖全画面，请手动框选。</p>
<p>强边密度只反映轮廓、纹理等细节的密集程度。每个尺寸用 32、48、64 三个灰度阈值复核。方向反转时请按实际发布尺寸选稿。这些读数不能代表眼动、辨认率或审美。盲看使用无标记的完整取样图，按显示空间等比缩放。简洁感为自定 1 至 7 分题，按同一人评过的两张图配对计算。</p>
<p>画面按原比例以白底合成，最长边至多 1024 px。差异图把同位置 RGB 任一通道绝对差达到阈值的像素标为橙色。移位、光色、压缩都会影响数值。画幅比例不同会停用逐像素比较，画面无自动配准。框选区域固定在画面上，不跟随移动的物体。</p>
<p>灰值取 0.2126 R + 0.7152 G + 0.0722 B 的四舍五入值。暗部低于 85。强边统计横竖相邻灰值差至少 48 的像素对，占全部相邻对的比例。这些设置只用于同题比较。投影大小和笔画像素不能代替视线、记忆、审美或销售统计。</p>
<p>相对变化是 (B − A) / A。基线为零时只看绝对差。目标差距是距离上下限区间最近的距离，落在区间内计零。记录表保留原始精度，不加权汇总。</p></details>
</main>
</div>
<dialog id="importer"><h2>比较自己的图</h2>
<p>用同一作品的两版 PNG、JPEG 或 WebP，画幅和位置尽量对齐。也可在画室中留一版后直接对照。</p>
<div class="files"><label>A · 基线<input id="fileA" type="file" accept="image/png,image/jpeg,image/webp"></label><label>B · 修改稿<input id="fileB" type="file" accept="image/png,image/jpeg,image/webp"></label></div>
<p class="muted" id="importHint"></p><div class="actions end"><button data-dismiss>取消</button><button id="go" class="green">比较</button></div>
</dialog>
<dialog id="download"><h2>保存这次比较</h2><p>包含本组名称、选框、目标、各项读数和盲看统计。JSON 还包括盲看顺序、回答与图层读数。两种格式均不带图片。</p>
<div class="actions end"><button data-dismiss>取消</button><button id="csv">CSV 表格</button><button id="json" class="green">完整 JSON</button></div></dialog>
<dialog id="test"><div id="testBody"></div></dialog>`;
const style=`*{box-sizing:border-box}button,select,input{font:inherit;color:inherit}button,select,summary{cursor:pointer}button,input,select{min-width:0;border:1px solid #ccd7d3;background:#fffefa;border-radius:7px;padding:8px 13px}button{font-weight:500;line-height:1.4;white-space:nowrap}button:hover,select:hover{border-color:#36746d}button:disabled,select:disabled{opacity:.42;cursor:default}button:focus-visible,select:focus-visible,input:focus-visible,summary:focus-visible{outline:2px solid #d4622f;outline-offset:2px}
button.green,button[aria-pressed=true]:not(.reading){background:#175751;color:white;border-color:#175751}
button.flat{padding:5px 3px;border:0;background:transparent;color:#185d56}button.flat:hover{text-decoration:underline}select{max-width:100%;padding:6px 9px}input{padding:6px 8px}input[type=checkbox]{accent-color:#175751}
[hidden]{display:none!important}
:host{color-scheme:light;display:block;font:14px/1.55 "Microsoft YaHei",sans-serif;color:#213e3b;text-align:left;letter-spacing:normal}
#shell{min-height:100dvh;background:#f7f6f1}header,.row,.spread,.topline,.actions,.legend,.brand,.limits,.seg,figcaption{display:flex;align-items:center}
header,.spread,.topline,.legend{justify-content:space-between}
header{padding:14px max(3.2vw,calc((100vw - 1490px)/2));background:#fffef9;border-bottom:1px solid #dfdfd6;gap:12px}
.brand{gap:9px;white-space:nowrap}.brand b{font:600 24px/1.3 "STKaiti","KaiTi",serif}.brand span{border-left:1px solid #ccd5d0;padding-left:13px;font-size:15px;letter-spacing:.06em}
.actions,.gap,.limits{gap:9px;flex-wrap:wrap}
nav{display:flex;overflow:auto;background:#fffef9;gap:clamp(12px,2.4vw,36px);padding:0 max(3.2vw,calc((100vw - 1490px)/2));box-shadow:0 1px #e6e5dc}
nav:empty{display:none}
nav button,nav button[aria-pressed=true]:not(.reading){background:none;border:0;border-radius:0;color:#586969;padding:13px 2px 11px;border-bottom:3px solid transparent}
nav button[aria-pressed=true]:not(.reading){font-weight:600;color:#134e49;border-color:#185a54}
main{width:min(93.6vw,1490px);margin:auto;padding:21px 0 60px}
h1,h2,h3,p,figure{margin:0}h1{font:600 clamp(24px,2.2vw,34px)/1.32 "STKaiti","Kaiti SC","KaiTi",serif;letter-spacing:.03em}
h2{font-size:19px;letter-spacing:.03em}h3{font-size:16px}
.intro p,.muted,.legend,#layerHint{color:#61716d}.intro p{margin:5px 0 16px}
.grid{display:grid;grid-template-columns:minmax(0,1.56fr) minmax(420px,1fr);gap:clamp(16px,2vw,32px);align-items:start}
article,aside,section,details{min-width:0;padding:18px;border:1px solid #dfe1d8;background:#fffefa;border-radius:13px}
article{padding:14px 16px}.topline{gap:10px;flex-wrap:wrap}.seg{border-radius:8px;background:#edeee8;padding:3px;gap:3px}
.seg button{background:transparent;border:0;padding:6px 14px}
#pair{display:flex;gap:14px;align-items:flex-start;margin:11px 0}
figure{flex:1;min-width:0}figcaption{gap:9px;font-size:13px;margin:0 0 8px;white-space:nowrap}
figcaption b{font:italic 600 18px Georgia;color:#b24d28}figcaption span{overflow:hidden;text-overflow:ellipsis}
canvas{display:block;width:100%;height:auto;max-height:61vh;margin:auto;box-shadow:0 1px 5px #27373713}
.drawing canvas{touch-action:none;cursor:crosshair;outline:2px dashed #ca512c}#pair[data-mode=small] canvas{max-width:160px}
.legend{gap:9px;padding-bottom:11px;font-size:12px;flex-wrap:wrap}
#dims{font-variant-numeric:tabular-nums}
#alert:not(:empty){padding:6px 0;color:#9e3b16}#region,#layer{flex:1;max-width:320px}
.changes{margin:9px 0 0;justify-content:space-between;font-size:13px}.changes select{padding:3px}
#newRegion{display:flex;gap:8px;align-items:center;flex-wrap:wrap;border-top:1px solid #e6e5dc;margin-top:8px;padding:12px 0}
#rname{width:125px}#layerBar{margin:12px 0 5px}#layerHint{font-size:12px}
.cols{display:grid;grid-template-columns:minmax(0,1.62fr) minmax(0,.84fr) minmax(0,.84fr) minmax(0,1fr);text-align:right;width:100%;gap:3px;align-items:center;font-variant-numeric:tabular-nums}
.cols span:first-child{text-align:left;white-space:normal;overflow-wrap:anywhere}
.tablehead{font-size:12px;color:#667976;padding:12px 6px 7px;border-bottom:1px solid #e4e6de}
.reading{border:0;border-radius:5px;font-weight:400;background:transparent;padding:10px 6px;font-size:14px;border-bottom:1px solid #edeee8;color:#213e3b}
.reading small{font-size:11px;color:#61716d;margin-left:4px}.reading:hover{background:#f8f6eb}.reading[aria-pressed=true]{background:#e8f1ed;box-shadow:inset 3px 0 #2c6e64}
[data-tone=good]{color:#116550;font-weight:600}[data-tone=bad]{color:#a4401e;font-weight:600}
#readings{scrollbar-width:thin;max-height:442px;overflow:auto}#more{font-size:12px;padding:8px 0 0}.history{margin-top:12px;border-top:1px solid #e6e5dc;padding-top:10px;font-size:13px}.history button{padding:5px 8px}#log{margin-top:6px;overflow-wrap:anywhere}#priorValue{margin-top:5px;color:#186058;font-weight:600}.cols{overflow-wrap:anywhere}.intro p{max-width:76em}#newRegion{overflow-wrap:anywhere}
#detail{background:#f5f4ed;padding:14px;margin:15px 0 8px;border-radius:9px}#state{font-size:13px}
#math{margin-top:5px;font-weight:600;font-size:15px}
#help,#decision,.note{font-size:13px;margin-top:7px}#help{color:#506762}#decision{color:#304f49}.limits{gap:6px;margin-top:13px;font-size:13px}.limits input{width:70px}.limits button{padding:6px}
#audience,details{margin-top:16px}#question{flex:1;min-width:196px}#audience .row{margin:11px 0}#audience .muted,details p,#source{font-size:13px;margin-top:7px}summary{font-weight:600}
dialog{background:#fffef9;color:inherit;border:0;box-shadow:0 20px 60px #102e3033;border-radius:14px;padding:26px;width:min(560px,94vw);max-height:92dvh;overflow:auto}
dialog::backdrop{background:#14252588}dialog p{margin:11px 0}.files label{display:grid;gap:4px;margin:12px 0}.end{justify-content:flex-end;margin-top:18px}
#test{max-width:100%;max-height:100%;width:100%;height:100%;border-radius:0;text-align:center;padding:12px}
#test[open]{display:grid;place-items:center}#test::backdrop{background:#fffefa}#testBody{width:min(100%,1170px)}
#test .actions{justify-content:center;margin-top:14px}#test img{max-width:96%;max-height:69vh;display:block;margin:auto}#test .two{display:flex;justify-content:center;align-items:center;gap:10px}#test .two img{max-width:48%}
@media(max-width:1020px){.grid{grid-template-columns:1fr}#pair{gap:9px}main{max-width:820px}#readings{max-height:none}#pair canvas{max-height:60vh}}
@media(max-width:580px){:host{font-size:13px}.brand b,.brand span{display:none}.brand svg{width:30px}.actions{gap:6px}header{padding:10px 12px}.intro p{font-size:13px;line-height:1.6}main{width:94vw;padding-top:15px}nav{gap:19px}article,aside,section,details{padding:11px}button,.seg button{padding:6px 8px}#pair{gap:7px}.topline{gap:4px}.seg{gap:0}#detail{padding:11px}.limits input{width:55px}.reading{font-size:12px;padding:9px 4px}.tablehead{padding:9px 4px;font-size:11px}.reading small{font-size:10px}h2{font-size:17px}.legend{gap:4px}.intro h1{font-size:23px}.cols{grid-template-columns:1.45fr .83fr .83fr 1fr}.cols span{overflow-wrap:anywhere;white-space:normal}.limits button{padding:5px}#test{padding:10px}}
.panetop{gap:6px;flex-wrap:wrap;border-bottom:1px solid #e6e5dc;padding-bottom:13px}
#overview,#scaleBody,.reportBlock,#subjectBody{min-width:0}
.reportBlock{padding:16px 0;border-bottom:1px solid #e5e6db}
.reportBlock h2{font-size:17px;font-weight:600;letter-spacing:0;overflow-wrap:anywhere;line-height:1.55}
.reportBlock .spread{gap:10px;align-items:baseline}
.sizeTag,.smallText,.scaleHead,#showOutline{color:#566d68;font-size:12px}
.sizeTag{flex-shrink:0}
.bigDelta{display:flex;align-items:baseline;gap:12px;flex-wrap:wrap;margin:5px 0 2px;font-size:13px;color:#41605b;font-variant-numeric:tabular-nums}
.bigDelta strong{font:600 clamp(24px,2.1vw,30px)/1.4 Georgia,"Microsoft YaHei",sans-serif;color:#165750}
.bigDelta strong small{font:500 13px "Microsoft YaHei",sans-serif;margin-left:4px}
.scaleGrid,.edgeGrid{display:grid;grid-template-columns:1.1fr 1fr 1fr 1.15fr .88fr;gap:4px;align-items:center;text-align:right;font-variant-numeric:tabular-nums}
.edgeGrid{grid-template-columns:1fr 1fr 1fr 1fr}
.scaleGrid,.edgeGrid{padding:7px 8px;font-size:13px}
.scaleGrid span:first-child,.edgeGrid span:first-child{text-align:left}
.scaleHead{font-size:12px;padding-top:12px;padding-bottom:4px}
.scaleRow{background:transparent;width:100%;border:0;font-weight:400;border-radius:4px}
.scaleRow:hover{background:#f5f2e7}
#scaleRows .scaleRow[aria-pressed=true]{color:#173b35;background:#e6f0eb;box-shadow:inset 3px 0 #297b6f;font-weight:600}
.bar{height:16px;position:relative;background:linear-gradient(to right,transparent calc(50% - .5px),#81978c calc(50% - .5px),#81978c calc(50% + .5px),transparent calc(50% + .5px))}
.bar i{position:absolute;background:#29776e;height:7px;top:4.5px;border-radius:1px}
.bar i.left{background:#a75c3c;right:50%}.bar i.right{left:50%}
.finding,.scaleError{font-size:13px;line-height:1.65;margin-top:8px;color:#33544f;overflow-wrap:anywhere}
.finding[data-flip="true"],.scaleError{color:#99401e;font-weight:600}
.checks{margin:8px 0 0;padding:0;border:none;color:#526c66;font-size:12px}
.checks summary{font-weight:400}
#edgeRows div[data-current=true]{background:#edf2eb;font-weight:600}
#noSubject p,#baseNote,#priorDesign{margin:12px 0 9px}
.nextStep{padding:12px 14px 8px;border-radius:8px;margin-top:15px;background:#f5f3e9;font-size:13px}
.nextStep button{margin-top:3px}
#showOutline{display:flex;gap:3px;align-items:center}
#zoneLine{margin:11px 0 7px;font-size:13px}#zoneLine select{padding-block:4px}
#caseOutcome{max-width:70ch;overflow-wrap:anywhere}
#scaleBody .empty{color:#738581}
#simplicityScores{margin:5px 0}
#test .ratePair{gap:24px;align-items:stretch}
.ratePair figure{display:flex;flex-direction:column;justify-content:space-between}
#test .ratePair img{max-width:100%;max-height:53vh;object-fit:contain}
.scoreLabel{margin:6px 0 3px;font-size:13px}
.rating{display:flex;gap:5px;justify-content:center;flex-wrap:wrap}
.rating button{min-width:32px;padding:7px 10px}
@media(min-width:1021px){#pair[data-mode=small],#pair[data-mode=mid]{justify-content:center}#pair[data-mode=small] figure{max-width:200px}#pair[data-mode=mid] figure{max-width:320px}}
@media(max-width:580px){
 .reportBlock{padding:12px 0}.reportBlock h2{font-size:16px}.panetop{padding-bottom:10px}
 .scaleGrid,.edgeGrid{font-size:12px;padding:7px 4px;gap:2px}.scaleHead{font-size:11px}
 .scaleGrid{grid-template-columns:1.25fr 1fr 1fr .95fr .8fr}
 .bigDelta{gap:8px}.bigDelta strong{font-size:24px}.sizeTag{font-size:11px}
 #zoneLine{gap:4px;font-size:12px}#region{max-width:50%}#zoneLine #delete{padding:3px}
 #views{flex:auto;justify-content:space-between}#views button{flex:1}
 .topline .actions{margin-left:auto}
 #test .ratePair{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px 6px}
 #test .ratePair figure{display:contents}#test .ratePair img{grid-row:1}
 #test .ratePair figure:last-child img{grid-column:2}
 #test .ratePair figure>div{grid-column:1 / -1;display:flex;align-items:center;gap:7px;justify-content:center}
 .rating{gap:4px;flex-wrap:nowrap}.rating button{min-width:clamp(28px,9vw,39px);padding:8px 4px}
 .nextStep{padding:10px}.scoreLabel{font-size:12px}
}
`;
const M=ReviewMath,finite=Number.isFinite;
const el=(tag,s,cls="")=>{const n=document.createElement(tag);if(s!==undefined)n.textContent=s;n.className=cls;return n};
const fmt=v=>!finite(v)?"—":M.round(v,2).toLocaleString("zh-CN",{maximumFractionDigits:2});
const signed=v=>!finite(v)?"—":Math.abs(v)<.005&&v!==0?(v<0?"−<0.01":"+<0.01"):(v>=.005?"+":"")+fmt(v);
const unit=k=>k==="%"?" 个百分点":k?" "+k:"";
const verdict=t=>["接近","达标"].includes(t)?"good":t==="偏离"?"bad":"";
let pin=null;
function open(cases,embedded=false){
  const host=el("div");host.id="dailyReview";
  const modal=embedded?el("dialog"):null;
  if(modal){
    modal.setAttribute("aria-label","版本对照");
    modal.style.cssText="margin:0;padding:0;width:100vw;max-width:none;height:100dvh;max-height:none;overflow:auto;border:0;border-radius:0";
    document.body.append(modal);modal.append(host);modal.showModal();
  }else document.body.append(host);
  const root=host.attachShadow({mode:"open"});
  root.innerHTML="<style>"+style+"</style>"+markup;
  const $=id=>root.getElementById(id);
  const canvases=[$("canvasA"),$("canvasB")];
  const msg=s=>$("alert").textContent=s;
  let c,a,b,frame,table=[],regionRows=[],seq=0,mode="side",zoom=false,drag=null,box=null,busy=false;
  const clip=x=>Math.min(1,Math.max(0,x));
  const size=i=>[i.naturalWidth||i.width,i.naturalHeight||i.height];
  async function loadImage(src){
    if(typeof src!=="string")return src;
    const i=new Image();i.src=src;await i.decode();return i;
  }
  function fit(img,dims){
    const cv=el("canvas");cv.width=dims[0];cv.height=dims[1];
    const g=cv.getContext("2d",{willReadFrequently:true});
    g.fillStyle="white";g.fillRect(0,0,cv.width,cv.height);g.imageSmoothingQuality="high";
    g.drawImage(img,0,0,cv.width,cv.height);
    return {...M.sample(g.getImageData(0,0,cv.width,cv.height)),canvas:cv};
  }
  const shrink=(w,h)=>{const s=Math.min(1,1024/Math.max(w,h));return [Math.max(1,Math.round(w*s)),Math.max(1,Math.round(h*s))]};
  // Only keep the active pair in memory. Smaller scales are resampled from
  // the same white-backed images as the original comparison.
  let scales=[],analysis=[],overview=true;
  const reduced=()=>mode==="small"||mode==="mid";
  const active=()=>scales.find(q=>q.mode===mode)||scales[0];
  const percent=v=>finite(v)?fmt(v)+"%":"—";
  const fine=v=>finite(v)?M.round(v,3).toLocaleString("zh-CN",{maximumFractionDigits:3})+"%":"—";
  function buildScales(sources){
    scales=[];
    for(const [key,width] of [["side",a.w],["mid",320],["small",160]]){
      const disabled=key!=="side"&&(!c.same||width>=a.w);
      $("views").querySelector('[data-view="'+key+'"]').hidden=disabled;
      if(disabled||!c.same)continue;
      const dims=[width,Math.max(1,Math.round(a.h*width/a.w))];
      const images=key==="side"?[a,b]:sources.map(img=>fit(img,dims));
      const [x,y]=images.map(M.profile);
      scales.push({mode:key,width,images,x,y});
    }
  }
  function evidence(){
    analysis=scales.map(({x,y})=>M.compareProfiles(x,y,c.zones));
  }
  function big(id,value,suffix){
    $(id).replaceChildren(el("span",value),el("small",suffix));
  }
  function directionText(trend,up,down){
    if(!trend.n)return "没有足够的有效读数。";
    if(trend.reversed)return "方向反转";
    const count=Math.max(trend.pos,trend.neg);
    return count?(count===trend.n?(count===1?"本档":"各档均"):count+" / "+trend.n+" 档")+(trend.pos?up:down):"各档持平";
  }
  function summary(){
    $("overview").hidden=!overview;$("metrics").hidden=overview;
    $("overviewTab").setAttribute("aria-pressed",String(overview));
    $("metricsTab").setAttribute("aria-pressed",String(!overview));
    $("scaleError").hidden=c.same;$("scaleBody").hidden=!c.same;
    $("changeRow").hidden=reduced();
    $("baseNote").textContent="画面与改动按原取样比较。图层和投影保留各自的测量单位。";
    if(!overview||!c.same)return;
    const i=scales.indexOf(active()),current=analysis[i],zone=c.zones[c.region];
    const spot=s=>s.regions.find(z=>z.id===zone.id);
    const z=spot(current),edge=current.edges[1];
    const shares=analysis.map(spot);
    const trend=M.direction(shares.map(s=>s?.delta));
    const edges=analysis.flatMap(s=>s.edges);
    const density=M.direction(edges.map(e=>e.delta));
    $("scaleName").textContent="取样宽 "+current.width+" px";
    $("subjectTitle").textContent=z?(zone.fromLayer?zone.name:"重点 · "+zone.name):"重点在哪里？";
    $("noSubject").hidden=!!z;$("subjectBody").hidden=!z;
    if(z){
      big("contrastDelta",finite(z.delta)?signed(z.delta):"未测",finite(z.delta)?"个百分点":"");
      $("spotBase").textContent="框占画面 "+percent(z.area)+(finite(z.delta)?
        "　单位面积对比为全图平均的 "+fmt(z.densityA)+" → "+fmt(z.densityB)+" 倍":"　至少一张图没有明暗差，无法计算份额差。");
      const max=Math.max(5,...shares.map(x=>Math.abs(x.delta??0)));
      $("scaleRows").replaceChildren(...shares.map((s,j)=>{
        const btn=el("button",undefined,"scaleRow scaleGrid");
        btn.dataset.width=analysis[j].width;btn.setAttribute("aria-pressed",String(i===j));
        const track=el("span",undefined,"bar"),mark=el("i",undefined,s.delta<0?"left":"right");
        mark.style.width=(50*Math.abs(s.delta??0)/max)+"%";track.append(mark);track.setAttribute("aria-hidden","true");
        btn.append(el("span",analysis[j].width+" px"),el("span",percent(s.a)),el("span",percent(s.b)),track,el("span",signed(s.delta)));
        btn.onclick=()=>{showMode(scales[j].mode);$("scaleRows").children[j]?.focus({preventScroll:true})};
        return btn;
      }));
      $("spotHint").dataset.flip=String(trend.reversed);
      const signal=directionText(trend,"上升","下降");
      $("spotHint").textContent=trend.reversed?"大小图的方向相反。请按发布宽度选稿。":
        !trend.n?"没有可比较的明暗对比。":
        "对比份额"+signal+"。"+(z.energyA===z.energyB&&Math.abs(z.delta)>.0001?
          "框内对比总量没变，变化来自框外。":"份额大不代表观众会先看到它。");
    }
    const edgeValue=r=>finite(r.relative)?signed(r.relative)+"%":finite(r.delta)?signed(r.delta)+" 点":"—";
    const gap=edge.delta;
    const change=!finite(gap)?"未测":gap===0?"0":(gap<0?"−":"+")+(Math.abs(gap)<.0005?"<0.001":Math.abs(gap).toFixed(3));
    big("edgeDelta",change,finite(gap)?"个百分点":"");
    $("edgeValues").textContent="A "+fine(edge.a)+"　→　B "+fine(edge.b);
    $("edgeHint").dataset.flip=String(density.reversed);
    const signals=directionText(density,"变密","变疏");
    $("edgeHint").textContent=density.reversed?"改变尺寸或阈值，方向会反转。暂不判断整体变简洁。":
      density.n?"共 "+density.n+" 组取样，"+signals+"。细节密度与观众的简洁感分开看。":"相邻像素不足，无法测量。";
    $("edgeRows").replaceChildren(...analysis.map((s,j)=>{
      const row=el("div",undefined,"edgeGrid");
      row.dataset.current=String(i===j);
      row.append(el("span",s.width+" px"),...s.edges.map(e=>el("span",edgeValue(e))));
      return row;
    }));
    const last=c.priorScales?.find(s=>s.width===current.width&&s.height===current.height);
    const oldShare=last?.regions?.find(r=>r.id===zone.id);
    const oldEdge=last?.edges?.[1];
    const changes=[];
    if(z&&finite(z.b)&&finite(oldShare?.b)&&oldShare.a===z.a)
      changes.push("对比份额 "+signed(z.b-oldShare.b)+" 个百分点");
    if(finite(edge.b)&&finite(oldEdge?.b)&&oldEdge.a===edge.a)
      changes.push("强边密度 "+signed(edge.b-oldEdge.b)+" 个百分点");
    $("priorDesign").hidden=!changes.length;
    $("priorDesign").textContent="相对上轮 B　"+changes.join("，");
    $("nextStep").textContent=!z?"先框住想强调的对象。也可在「逐项变化」里核对实际改动。":
      !finite(z.delta)?"请挑选有明暗层次的图片，再比较对比份额。":
      trend.reversed&&Math.abs(z.delta)>1e-10?current.width+" px 下，"+(z.delta>0?"B":"A")+" 的框内对比份额更高。换到 "+
        analysis[shares.findIndex(s=>s.delta*z.delta<0)].width+" px 时则相反。请按目标尺寸确认。":
      z.delta<0?"若要强调「"+zone.name+"」，可先降低框外最抢眼处的明暗反差，再看这块的份额。":
      z.delta>0?"若要突出「"+zone.name.replace(/ · 两版范围$/,"")+"」，可以让没看过画面的人看 3 秒，听他们先提到什么。":
      "这块的份额不变。若主要改了颜色或内容，请用盲看判断效果。";
  }
  function showMode(key){
    if(!c||busy)return;
    stopDraw();zoom=false;mode=key;
    if(reduced())overview=true;
    view();
  }
  $("overviewTab").onclick=()=>{overview=true;showMode(mode)};
  $("metricsTab").onclick=()=>{overview=false;showMode(reduced()?"side":mode)};
  $("outline").onchange=()=>{if(c)view()};
  $("markSubject").onclick=()=>{if($("newRegion").hidden)$("draw").click();$("pair").scrollIntoView({block:"nearest"})};
  function tabs(){
    $("cases").replaceChildren();
    if(embedded&&cases.length===1)return;
    for(const entry of cases){
      const btn=el("button",entry.tab);
      btn.setAttribute("aria-pressed",String(entry===c));
      btn.onclick=()=>load(entry);
      $("cases").append(btn);
    }
  }
  async function load(entry){
    const uid=++seq;msg("正在取样…");busy=true;
    try{
      const [ia,ib]=await Promise.all([loadImage(entry.a.url),loadImage(entry.b.url)]);
      if(uid!==seq)return;
      const da=shrink(...size(ia)),db=shrink(...size(ib));
      // Match resolution without forcing unrelated aspect ratios into the same box.
      if(Math.abs(da[0]*db[1]-db[0]*da[1])<=Math.min(Math.max(...da),Math.max(...db))*.51){
        const common=da[0]<db[0]?da:db;da.splice(0,2,...common);db.splice(0,2,...common);
      }
      const first=fit(ia,da),second=fit(ib,db);
      // Re-sample from decoded PNGs in both the editor and standalone tool.
      // The browser can use a different reduction filter for canvas sources.
      const [baseline,...sources]=await Promise.all([fingerprint(first),
        ...[first,second].map(s=>loadImage(s.canvas.toDataURL("image/png")))]);
      if(uid!==seq)return;
      entry.baseline=baseline;
      a=first;b=second;c=entry;
      c.same=a.w===b.w&&a.h===b.h;
      c.layers=c.a.map&&c.b.map?M.layers(c.a.map,c.b.map):[];
      if(!c.layers.some(x=>x.id===c.layer))c.layer=c.layers[0]?.id;
      $("previous").hidden=!pin;
      $("pin").disabled=$("history").disabled=!c.same||!baseline;
      $("log").textContent=c.last?"上轮 B 为 "+c.last:"固定 A，下一轮只换 B。可沿用本轮目标和选框。";
      c.votes??=[];c.goals??={};c.threshold??=16;
      c.zones??=[{name:"全画面",rect:M.full},...c.regions];
      if(c.region==null){
        c.region=Math.max(0,c.zones.findIndex(z=>z.name===c.designRegion));
        if(embedded&&c.a.map)frameLayer(c.layers.find(x=>x.id===c.layer));
      }
      buildScales(sources);
      mode="side";zoom=false;stopDraw();
      $("threshold").value=String(c.threshold);
      $("heading").textContent=c.title;$("brief").textContent=c.brief;
      $("source").textContent=c.source;
      $("nameA").textContent=c.a.name;
      $("layerBar").hidden=!c.layers.length;
      $("layer").replaceChildren(...c.layers.map(o=>new Option(o.name+(o.status?" · "+o.status:""),o.id)));
      if(c.layers.length)$("layer").value=c.layer;
      $("question").value=c.question;
      $("firstOnly").checked=!!c.firstOnly;
      $("threshold").disabled=!c.same;
      $("views").querySelector('[data-view="diff"]').disabled=!c.same;
      $("draw").disabled=!c.same;$("newRegion").hidden=true;
      msg(c.same?"":"画幅比例不同，已停用逐像素差异和框选。仍可并排看图、比较各自的读数和盲看。");
      tabs();zones();scores();update();host.dataset.ready="true";
    }catch(error){msg("没有读到这组图片，请检查格式与大小。");console.error(error)}
    finally{if(seq===uid)busy=false}
  }
  function frameLayer(layer){
    const rect=c.same&&M.layerFrame(layer);
    if(!rect)return;
    const name=layer.name.slice(0,30)+" · 两版范围";
    let i=c.zones.findIndex(z=>z.name===name&&z.rect.every((v,j)=>v===rect[j]));
    if(i<0){
      const id="user-"+(c.nextId=(c.nextId||0)+1);
      c.zones.push({id,user:true,name,rect,fromLayer:layer.id});i=c.zones.length-1;
    }
    c.layer=layer.id;c.region=i;
  }
  function zones(){
    $("region").replaceChildren(...c.zones.map((q,i)=>new Option(q.name+(q.protect?" · 保护":""),String(i))));
    if(c.same&&c.layers.length){
      const group=el("optgroup");group.label="按图层定位两版范围";
      c.layers.forEach((layer,i)=>{
        if(M.layerFrame(layer))group.append(new Option("框住"+layer.name,"frame-"+i));
      });
      if(group.children.length)$("region").append(group);
    }
    $("region").value=String(c.region);$("delete").hidden=!c.zones[c.region].user;
  }
  function readingsForLayer(layer){
    if(!layer){$("layerHint").textContent="";return []}
    const {id,left:l,right:r}=layer;
    const states={on:"接触",off:"脱离",outside:"画外",unknown:"未知",behind:"前后反置"};
    const surface={original:"原画",gold:"鎏金",silver:"镜面银",ice:"透冰"};
    const hint=(x,y,names)=>[x,y].map(k=>names[k]||"—").join(" → ");
    $("layerHint").textContent=[layer.status.startsWith("仅")?"只有一版含此层，缺失量不按零算。":"",
      l.contact||r.contact?"支点 "+hint(l.contact,r.contact,states):"",
      l.kind||r.kind?"材质 "+hint(l.kind,r.kind,surface):""].filter(Boolean).join("　");
    const keys=[
      ["visible","整层可见","%","扣除出框与前景遮挡后，剩余透明度总量占完整图层的比例。"],
      ["occluded","画内被挡","%","前景遮住的部分占画内层的比例。遮住杯垫可以是有意安排。"],
      ["inFrame","画内","%","完整图层透明度中落在画幅内的比例。"],
      ["height","占画高","%","完整外框高度除以画高，包含被挡和出框部分。"],
      ["width","占画宽","%","完整外框宽度除以画宽。"],
      ["stretch","拉伸比","倍","包含联动的最大与最小方向缩放比，等比缩放和单独旋转时为 1。"],
      ["x","中心横坐标","%","从画面左侧算起，完整外框中心占画宽的位置。"],
      ["y","中心纵坐标","%","从画面上侧算起，完整外框中心占画高的位置。"],
      ["angle","平面角度","°","本层含联动的角度读数。差值是读数相减，不代表旋转路径。"],
      ["rank","前后次序","位","可见层从前向后排列，1 表示最前。"],
      ["melt","融化程度","%","画稿设置值，不能衡量实际流体体积。"],
      ["twist","旋扭","°","本层局部旋扭的设置值。"],["bulge","鼓起","%","负值表示内收。"]
    ];
    return keys.filter(([k])=>finite(l[k])||finite(r[k])).filter(([k])=>!["melt","twist","bulge"].includes(k)||l[k]||r[k])
      .map(([k,label,unit,help])=>({key:"layer/"+id+"/"+k,label,unit,help,a:l[k],b:r[k]}));
  }
  const def=(key,label,unit,help,x,y)=>({key,label,unit,help,a:x,b:y});
  function calculate(){
    const zone=c.zones[c.region],ra=M.stats(a,zone.rect),rb=M.stats(b,zone.rect);
    const layer=readingsForLayer(c.layers.find(x=>x.id===c.layer));
    const k="zone/"+zone.id+"/",tag=c.region?"选区":"整体";
    const general=[
      def(k+"edge",tag+"强边","%","灰值跳变至少 48 的水平或垂直相邻像素对占比。纹理、字形和轮廓都可能产生强边。",ra.edges,rb.edges),
      def(k+"dark",tag+"暗部","%","灰值小于 85 的取样点占比。暗部多不一定更压抑。",ra.dark,rb.dark),
      def(k+"gray",tag+"平均灰值","","按 0 至 255 计，数值越高越亮。",ra.gray,rb.gray)
    ];
    regionRows=c.zones.map(z=>{
      const measurement=M.region(a,b,z.rect,c.threshold);
      return {...z,measurement};
    });
    frame=regionRows[c.region].measurement;
    const changes=regionRows.filter(z=>z.measurement).map(z=>({
      key:"change/"+z.id,label:z.name+"改动",unit:"%",a:0,b:z.measurement.rate,zone:z.id,
      goal:z.protect?{max:0}:{},help:"以 A 对自身为零基线。B 是框内较 A 达到差异阈值的像素占比。固定选框不跟随物体。"+(z.protect?"此处预设保护，可把上限改为能接受的改动比例。":"")
    }));
    return [...c.rows,...layer,...changes,...general];
  }
  $("more").onclick=()=>{c.showAll=!c.showAll;if(!c.showAll)c.key=table[0].key;update()};
  function update(pick){
    if(!c)return;
    c.zones.forEach((z,i)=>{z.id??=String(i)});
    evidence();
    table=calculate().map(x=>{
      const limits=c.goals[x.key]??x.goal??{};
      return {...x,limits,result:M.judge(x.a,x.b,limits)};
    });
    const which=pick||c.key;
    const current=table.find(x=>x.key===which)||table[0];c.key=current.key;
    if(table.indexOf(current)>=7)c.showAll=true;
    $("more").hidden=table.length<=7;
    $("more").textContent=c.showAll?"收起 ↑":"展开其余 "+(table.length-7)+" 项 ↓";
    $("readings").replaceChildren(...table.slice(0,c.showAll?undefined:7).map(row=>{
      const {a,b,key,label,unit:u,result:d}=row;
      const n=el("button",undefined,"cols reading"),name=el("span",label);
      if(u)name.append(el("small",u));
      const delta=el("span",signed(d.delta));delta.dataset.tone=verdict(d.state);
      n.dataset.metric=key;n.title=label+" · "+d.state+" · "+row.help;
      n.setAttribute("aria-pressed",String(key===current.key));
      n.append(name,el("span",fmt(a)),el("span",fmt(b)),delta);
      n.onclick=()=>{
        zoom=false;
        if(row.zone!==undefined){c.region=c.zones.findIndex(z=>z.id===row.zone);zones()}
        else if(row.focus){c.region=0;zones()}
        update(key);
      };
      return n;
    }));
    const item=$("readings").querySelector('[aria-pressed="true"]');
    if(item){const parent=$("readings"),y=item.getBoundingClientRect().top-parent.getBoundingClientRect().top;
      if(y<0||y+item.offsetHeight>parent.clientHeight)parent.scrollTop+=y-parent.clientHeight/2}
    details(current);view();
  }
  function details(row){
    const {label,a,b,unit:u,limits,result:d}=row;
    $("measureName").textContent=label;$("state").textContent=d.state;$("state").dataset.tone=verdict(d.state);
    $("math").textContent=finite(d.delta)?fmt(a)+" → "+fmt(b)+" "+u+"　"+signed(d.delta)+unit(u)
      +(finite(d.relative)&&["px","px²"].includes(u)?"（"+signed(d.relative)+"%）":""):"缺少一侧读数";
    const was=matched(row);
    $("priorValue").hidden=!was;
    $("priorValue").textContent=was?"上轮 B "+fmt(was.before)+" → 本轮 B "+fmt(b)+"　"+signed(was.delta)+unit(u):"";
    $("help").textContent=row.help;
    $("min").value=limits.min??"";$("max").value=limits.max??"";
    const dist=x=>fmt(x)+(u==="%"?" 个百分点":u);
    $("decision").textContent=!finite(d.progress)?"填一个或两个界限即可比较离目标还有多远。":
      d.from===0&&d.to===0?"两版都在范围内，不计为提升。":
      "距目标 "+dist(d.from)+" → "+dist(d.to)+"。"+(d.progress===0?"差距不变。":(d.progress>0?"缩小 ":"扩大 ")+dist(Math.abs(d.progress))+"。");
  }
  $("setGoal").onclick=()=>{
    try{
      const lo=$("min"),hi=$("max");
      if(!lo.validity.valid||!hi.validity.valid||!lo.value&&!hi.value)throw Error("请填写有效下限或上限。");
      const limits={};if(lo.value)limits.min=lo.valueAsNumber;if(hi.value)limits.max=hi.valueAsNumber;
      M.judge(0,0,limits);c.goals[c.key]=limits;update();
    }catch(e){$("decision").textContent=e.message}
  };
  $("clear").onclick=()=>{c.goals[c.key]={};update()};
  $("layer").onchange=()=>{
    c.layer=$("layer").value;zoom=false;
    const part=c.key.startsWith("layer/")?c.key.split("/").pop():"visible";
    update("layer/"+c.layer+"/"+part);
  };
  $("region").onchange=()=>{
    const v=$("region").value;
    if(v.startsWith("frame-")){
      frameLayer(c.layers[Number(v.slice(6))]);$("layer").value=c.layer;
      mode="side";overview=true;$("outline").checked=true;
    }else c.region=Number(v);
    zoom=false;stopDraw();zones();update("change/"+c.zones[c.region].id);
  };
  $("threshold").onchange=()=>{c.threshold=Number($("threshold").value);update()};
  function view(){
    summary();
    const detail=overview?null:table.find(x=>x.key===c.key),r=box||detail?.focus||(c.region?c.zones[c.region].rect:null);
    const images=active()?.images||[a,b];
    if(!r||reduced())zoom=false;
    $("showOutline").hidden=!r||zoom||reduced()||!$("newRegion").hidden;
    $("dims").textContent=c.same?"取样 "+images[0].w+" × "+images[0].h+" px":[a,b].map(i=>i.w+" × "+i.h).join(" / ");
    $("focus").disabled=!r||!$("newRegion").hidden||reduced();$("focus").textContent=zoom?"返回全图":"放大局部";
    $("nameB").textContent=mode==="diff"?"橙色为达到阈值的变化":c.b.name;
    $("pair").dataset.mode=mode;
    $("pair").classList.toggle("drawing",!$("newRegion").hidden);
    for(const n of $("views").children)n.setAttribute("aria-pressed",String(n.dataset.view===mode));
    for(const [i,img] of images.entries()){
      const cv=canvases[i],g=cv.getContext("2d");
      const [x,y,right,bottom]=M.bounds(img.w,img.h,zoom?r:M.full);
      cv.width=right-x;cv.height=bottom-y;
      cv.style.maxWidth="min(100%,"+(60*cv.width/cv.height)+"vh"+(reduced()?","+cv.width+"px":"")+")";
      if(i&&mode==="diff")g.putImageData(new ImageData(M.overlays(a,b,c.threshold),a.w,a.h),-x,-y);
      else g.drawImage(img.canvas,-x,-y);
      if(r&&!zoom&&!reduced()&&($("outline").checked||box)&&$("newRegion").hidden===!box){
        const [l,t,w,h]=M.bounds(img.w,img.h,r),s=img.w/365;
        g.lineWidth=3*s;g.strokeStyle="rgba(255,255,255,.92)";g.strokeRect(l,t,w-l,h-t);
        g.lineWidth=1.5*s;g.strokeStyle="#b74620";g.setLineDash([6*s,3*s]);g.strokeRect(l,t,w-l,h-t);
      }
    }
    $("caption").textContent=!$("newRegion").hidden?"在任意一幅图上拖出矩形。":reduced()?"已按此宽度重新取样。框线暂时隐藏。":
      mode==="diff"?"橙色为达到阈值的变化，读数仍比较原图。":zoom?"仅放大查看，测量范围不变。":
      c.zones[c.region].fromLayer&&!detail?.focus?"同一框包含两版的图层位置，也会计入框内背景。":
      r&&$("outline").checked?"虚线标出观察位置，不参与计算。":"按同一位置比较两张图。";
    $("changeText").textContent=frame?c.zones[c.region].name+"变化 "+fmt(frame.rate)+"%　"+fmt(frame.changed)+" / "+fmt(frame.total)+" px":"画幅不一致，未比较像素";
  }
  for(const n of $("views").children)n.onclick=()=>showMode(n.dataset.view);
  $("focus").onclick=()=>{zoom=!zoom;view()};
  function stopDraw(){drag=box=null;$("newRegion").hidden=true;$("draw").textContent="框选区域"}
  $("draw").onclick=()=>{
    if(!c||busy)return;
    if(!$("newRegion").hidden){stopDraw();view();return}
    mode="side";zoom=false;
    $("newRegion").hidden=false;$("draw").textContent="取消框选";
    $("rname").value="";$("protected").checked=false;$("addRegion").disabled=true;
    view();
  };
  $("cancelDraw").onclick=()=>{stopDraw();view()};
  const point=(cv,e)=>{const rect=cv.getBoundingClientRect();return [clip((e.clientX-rect.x)/rect.width),clip((e.clientY-rect.y)/rect.height)]};
  for(const cv of canvases){
    cv.onpointerdown=e=>{
      if(!e.isPrimary||e.button!==0||$("newRegion").hidden)return;
      e.preventDefault();cv.setPointerCapture(e.pointerId);
      drag={p:point(cv,e),id:e.pointerId};box=null;$("addRegion").disabled=true;
    };
    cv.onpointermove=e=>{
      if(drag?.id!==e.pointerId)return;
      const [x,y]=drag.p,[r,v]=point(cv,e);
      box=[Math.min(x,r),Math.min(y,v),Math.max(x,r),Math.max(y,v)];
      view();
    };
    cv.onpointerup=e=>{
      if(drag?.id!==e.pointerId)return;
      cv.onpointermove(e);drag=null;
      $("addRegion").disabled=(box[2]-box[0])*a.w<2||(box[3]-box[1])*a.h<2;
      if($("addRegion").disabled){box=null;view()}
    };
    cv.onlostpointercapture=()=>{if(drag){drag=box=null;view()}};
  }
  $("addRegion").onclick=()=>{
    if(!box)return;
    const id="user-"+(c.nextId=(c.nextId||0)+1);
    c.zones.push({id,user:true,name:$("rname").value.trim()||"自选区域 "+c.nextId,rect:box,protect:$("protected").checked});
    c.region=c.zones.length-1;$("outline").checked=true;stopDraw();zones();update("change/"+id);
  };
  $("delete").onclick=()=>{
    if(!c.zones[c.region].user)return;
    c.zones.splice(c.region,1);c.region=0;zoom=false;zones();update("change/0");
  };
  function scores(){
    const {a,b,delta,n}=M.tally(c.votes,"single"),p=M.tally(c.votes,"pair");
    const r=M.ratings(c.votes);
    $("firstOnly").disabled=$("question").disabled=n>0;$("undo").disabled=!c.votes.length;
    const pct=o=>o.n?o.yes+"/"+o.n+"（"+fmt(o.rate)+"%）":"尚无记录";
    $("scores").textContent=(c.firstOnly?"3 秒首提":"3 秒判定")+"　A "+pct(a)+"　B "+pct(b)+(finite(delta)?"　相差 "+signed(delta)+" 个百分点":"");
    $("simplicityScores").textContent=r.n?"简洁感　"+r.n+" 对评分　A 均分 "+fmt(r.a)+"　B 均分 "+fmt(r.b)+"　平均变化 "+signed(r.delta)+" 分":"简洁感　尚无成对评分";
    $("wins").textContent="并排偏好　A "+p.a+" 次　B "+p.b+" 次　相当 "+p.tie+" 次　都不选 "+p.neither+" 次";
  }
  $("question").oninput=()=>{if(!c.votes.some(x=>x.kind==="single"))c.question=$("question").value};
  $("firstOnly").onchange=()=>{c.firstOnly=$("firstOnly").checked;scores()};
  $("undo").onclick=()=>{c.votes.pop();scores()};
  let trial=0;
  const dialog=$("test"),stage=$("testBody");
  function trialPage(title,body,choices){
    const row=el("div",undefined,"actions");
    for(const [name,act] of choices){const n=el("button",name);n.onclick=act;row.append(n)}
    stage.replaceChildren(el("h2",title),body,row);
  }
  function stop(){trial++;dialog.close();scores()}
  function intro(){
    trialPage("请下一位看图",el("p","只记录本次回答。第一次看这组图时再参加 3 秒测试。"),
      [["看一张 · 3 秒",single],["评简洁感",simplicity],["并排选一张",pair],["返回对照",stop]]);
  }
  const mirrored=key=>key==="a"?"b":"a";
  const randomSide=()=>Math.random()<.5?"a":"b";
  async function single(){
    const id=++trial,t=M.tally(c.votes,"single");
    const side=t.a.n===t.b.n?randomSide():t.a.n<t.b.n?"a":"b";
    const i=el("img");i.src=(side==="a"?a:b).canvas.toDataURL();await i.decode();
    if(id!==trial)return;
    stage.replaceChildren(i);
    const cancel=()=>{trial++;document.removeEventListener("visibilitychange",lost);intro()};
    const lost=()=>{if(document.hidden)cancel()};
    document.addEventListener("visibilitychange",lost);
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    const start=performance.now();
    await new Promise(resolve=>setTimeout(resolve,3000));
    document.removeEventListener("visibilitychange",lost);
    if(id!==trial||!dialog.open)return;
    const ms=Math.round(performance.now()-start);
    trialPage("刚才看到了什么？",el("p","先请观众口头回答，再交给记录者。"),[
      ["记录回答",()=>{
        const record=choice=>()=>{c.votes.push({kind:"single",side,choice,ms});intro()};
        trialPage(c.question,el("p",c.firstOnly?"只判定第一项。后来补充的内容不计入。":"只按对方已经说出的内容判断，不给提示。"),[["符合",record("yes")],["未提到",record("no")],["作废",intro]]);
      }],["作废",intro]]);
  }
  function simplicity(){
    const left=randomSide(),box=el("div",undefined,"two ratePair"),votes={};
    const finish=()=>{
      if(!votes.a||!votes.b)return;
      c.votes.push({kind:"simplicity",left,...votes});intro();
    };
    const body=el("div");
    body.append(el("p","分别给两张图打分。1 分非常杂乱，7 分非常简洁。可以同分。"),box);
    trialPage("你觉得画面有多简洁？",body,[["记下这对评分",finish],["作废",intro]]);
    const save=stage.querySelector(".actions button");save.disabled=true;save.id="saveRatings";
    for(const [j,key] of [left,mirrored(left)].entries()){
      const wrapper=el("figure"),image=el("img"),row=el("div",undefined,"rating");
      const label=j?"右图":"左图";row.setAttribute("role","group");row.setAttribute("aria-label",label+"简洁感评分");
      image.alt=label;image.src=(key==="a"?a:b).canvas.toDataURL();
      const controls=el("div");controls.append(el("div",label,"scoreLabel"),row);
      for(let v=1;v<=7;v++){
        const btn=el("button",String(v));btn.setAttribute("aria-pressed","false");
        btn.onclick=()=>{
          votes[key]=v;save.disabled=!votes.a||!votes.b;
          for(const node of row.children)node.setAttribute("aria-pressed",String(node===btn));
        };
        row.append(btn);
      }
      wrapper.append(image,controls);box.append(wrapper);
    }
  }
  $("rateNow").onclick=()=>{if(c&&!busy){simplicity();dialog.showModal()}};
  function pair(){
    const side=randomSide(),box=el("div",undefined,"two");
    for(const s of [side,mirrored(side)]){
      const i=el("img");i.src=(s==="a"?a:b).canvas.toDataURL();box.append(i);
    }
    const pick=choice=>()=>{c.votes.push({kind:"pair",left:side,choice});intro()};
    trialPage("你更想留下哪一张？",box,[["左边",pick(side)],["右边",pick(mirrored(side))],["相当",pick("tie")],["都不选",pick("neither")],["作废",intro]]);
  }
  dialog.oncancel=e=>{e.preventDefault();stop()};
  $("blind").onclick=$("openTest").onclick=()=>{
    if(!c||busy)return;
    if(!c.question.trim()){$("question").focus();return}
    intro();dialog.showModal();
  };
  // A prior report supplies goals and B values, never votes or images.
  async function fingerprint(sample){
    if(!globalThis.crypto?.subtle)return "";
    const hash=await crypto.subtle.digest("SHA-256",sample.data);
    return sample.w+"x"+sample.h+"/"+Array.from(new Uint8Array(hash),x=>x.toString(16).padStart(2,"0")).join("");
  }
  function checkpoint(){
    const data=report();
    return {format:data.format,baseline:data.baseline,labels:data.labels,regions:data.regions,threshold:data.threshold,
      metrics:data.metrics,layerMetrics:data.layerMetrics,alignedSize:data.alignedSize,design:data.design};
  }
  function restore(previous){
    if(!c.baseline||previous.format!=="daily-review-1"||previous.baseline!==c.baseline)
      throw Error("基线 A 不同，未合并。请选回同一版原图。");
    if(!previous.alignedSize||!c.same)throw Error("两轮都需要同样大小的取样图。");
    if(![8,16,32,48].includes(previous.threshold)||!Array.isArray(previous.regions)||previous.regions.length>200)
      throw Error("这份记录的取样设置不可用。");
    const carry=previous.regions.map(({rect,name,id,protect,user},i)=>{
      if(!Array.isArray(rect)||rect.length!==4||!rect.every(v=>finite(v)&&v>=0&&v<=1)||
          rect[2]<=rect[0]||rect[3]<=rect[1]||typeof name!=="string"||!(/^(user-)?\d+$/.test(id)))throw Error("记录中的选框不完整。");
      const fromLayer=previous.regions[i].fromLayer;
      return {id:String(id),name:name.slice(0,40),rect,user:i>0&&!!user,protect:!!protect,
        fromLayer:typeof fromLayer==="string"?fromLayer.slice(0,160):undefined};
    });
    if(carry[0]?.id!=="0"||carry[0]?.rect.join()!==M.full.join()||new Set(carry.map(z=>z.id)).size!==carry.length)throw Error("缺少全画面基线。");
    const prior=new Map(),goals=Object.create(null);
    for(const row of [...previous.metrics,...previous.layerMetrics]){
      if(typeof row.key!=="string"||!row.limits)throw Error("记录中的目标缺失。");
      const limits={};
      for(const field of ["min","max"])if(finite(row.limits[field]))limits[field]=row.limits[field];
      M.judge(0,0,limits);goals[row.key]=limits;
      if(finite(row.b))prior.set(row.key,{a:row.a,b:row.b,unit:row.unit});
    }
    const last=String(previous.labels[1]).slice(0,128);
    const design=previous.design?.method==="adjacent-luma-v1"?previous.design:null;
    c.priorScales=Array.isArray(design?.scales)?design.scales.filter(s=>
      Number.isInteger(s?.width)&&Number.isInteger(s?.height)&&Array.isArray(s.edges)&&
      Array.isArray(s.regions)&&s.regions.every(r=>typeof r?.id==="string")):[];
    stopDraw();zoom=false;c.zones=carry;c.goals=goals;c.prior=prior;c.last=last;
    c.threshold=previous.threshold;$("threshold").value=String(c.threshold);
    c.nextId=Math.max(...carry.map(z=>Number(z.id.split("-").pop())||0));
    c.region=Math.max(0,carry.findIndex(z=>design?z.id===design.region:z.name===previous.selectedRegion));
    if(overview&&design)mode=scales.find(s=>s.width===design.width)?.mode||"side";
    c.key="change/"+carry[c.region].id;
    zones();update();$("log").textContent="沿用上轮选框、阈值与目标。上轮 B 为 "+last+"。";
  }
  function matched(row){
    const was=c.prior?.get(row.key);
    if(!was||!finite(row.b)||!finite(row.a)||!finite(was.a)||was.unit!==row.unit||Math.abs(was.a-row.a)>.0001)return null;
    if((row.zone!==undefined||row.key.startsWith("zone/"))&&c.threshold!==c.priorThreshold)return null;
    return {before:was.b,delta:row.b-was.b};
  }
  $("pin").onclick=()=>{
    if(!c?.baseline||!c.same)return;
    pin=checkpoint();
    $("log").textContent="已记住这轮读数。保持 A，换好 B 后点「沿用上轮」。关闭页面前请导出 JSON。";
    $("previous").hidden=false;
  };
  $("previous").onclick=()=>{
    try{restore(pin);c.priorThreshold=c.threshold;details(table.find(x=>x.key===c.key))}
    catch(error){$("log").textContent=error.message}
  };
  $("history").onclick=()=>$("priorFile").click();
  $("priorFile").onchange=async e=>{
    const f=e.target.files[0];e.target.value="";if(!f)return;
    try{
      if(f.size>8000000)throw Error("记录过大，请选本工具导出的 JSON。");
      const saved=JSON.parse(await f.text());restore(saved);c.priorThreshold=c.threshold;
      details(table.find(x=>x.key===c.key));
    }catch(error){$("log").textContent=error instanceof SyntaxError?"无法读取这份 JSON。":error.message}
  };
  function report(){
    const labels=[c.a.name,c.b.name];
    const byRegion=regionRows.map(z=>{
      const r=M.stats(a,z.rect),s=M.stats(b,z.rect);
      return {...z,a:r,b:s};
    });
    const allLayers=c.layers.flatMap(layer=>readingsForLayer(layer)).map(x=>{
      const limits=c.goals[x.key]??{};
      return {...x,limits,result:M.judge(x.a,x.b,limits)};
    });
    readingsForLayer(c.layers.find(x=>x.id===c.layer));
    const withPrior=x=>({...x,previous:matched(x)});
    return {format:"daily-review-1",baseline:c.baseline,previousLabel:c.last,time:new Date().toISOString(),title:c.title,labels,source:c.source,brief:c.brief,
      samples:[[a.w,a.h],[b.w,b.h]],alignedSize:c.same,threshold:c.threshold,selectedRegion:c.zones[c.region].name,
      regions:byRegion,layer:c.layer,layers:c.layers,metrics:table.map(withPrior),layerMetrics:allLayers.map(withPrior),extra:c.extra,
      design:{method:"adjacent-luma-v1",width:active()?.width,region:c.zones[c.region].id,scales:analysis},
      audience:{question:c.question,firstOnly:!!c.firstOnly,records:c.votes,single:M.tally(c.votes,"single"),
        pair:M.tally(c.votes,"pair"),simplicity:M.ratings(c.votes)}};
  }
  function csv(r){
    const rows=[["组别","A 版本","B 版本","项目","单位","A","B","变化 B−A","相对变化 %","下限","上限","距目标 A","距目标 B","目标差距缩小","判定","说明","上轮 B","与上轮 B 的差"]];
    const add=(category,...fields)=>rows.push([category,...r.labels,...fields]);
    const used=new Set();
    for(const x of [...r.metrics,...r.layerMetrics]){
      if(used.has(x.key))continue;used.add(x.key);
      const d=x.result;
      const label=x.key.startsWith("layer/")?r.layers.find(y=>x.key==="layer/"+y.id+"/"+x.key.split("/").pop())?.name:null;
      add(label||r.title,x.label,x.unit==="%"?"% / 差为百分点":x.unit,x.a,x.b,d.delta,["px","px²"].includes(x.unit)?d.relative:null,x.limits.min,x.limits.max,d.from,d.to,d.progress,d.state,x.help,x.previous?.before,x.previous?.delta);
    }
    for(const s of r.design.scales){
      const group="取样宽 "+s.width+" px";
      const metric=(title,x,y,unit,help)=>{
        const d=M.judge(x,y);
        add(group,title,unit,x,y,d.delta,d.relative,null,null,null,null,null,d.state,help);
      };
      for(const edge of s.edges)
        metric("强边密度 · 阈值 "+edge.threshold,edge.a,edge.b,"% / 差为百分点","相邻灰度差达到阈值的比例，不能推断简洁感评分。");
      for(const z of s.regions){
        metric(z.name+" · 取样面积占比",z.area,z.area,"% / 差为百分点","按当前宽度的像素边界计算。");
        metric(z.name+" · 明暗对比份额",z.a,z.b,"% / 差为百分点","框内明暗差在全图所占比例，不能推断注视率。");
        metric(z.name+" · 单位面积对比",z.densityA,z.densityB,"倍","相对于全图单位面积平均值。");
        metric(z.name+" · 明暗差总量",z.energyA,z.energyB,"灰阶","相邻灰度差均分至两端。");
      }
    }
    const {single:q,pair:p,simplicity:g}=r.audience;
    add("观众",(r.audience.firstOnly?"仅首提 · ":"")+r.audience.question,"% / 差为百分点",q.a.rate,q.b.rate,q.delta);
    add("观众","简洁感均分（1 至 7）","分",g.a,g.b,g.delta);
    add("观众","有效成对评分","对",g.n,g.n);
    add("观众","符合次数","次",q.a.yes,q.b.yes);add("观众","有效判定","次",q.a.n,q.b.n);
    add("观众","并排单选","次",p.a,p.b);add("观众","相当 "+p.tie+" 次，均不选 "+p.neither+" 次");
    const val=x=>{let s=String(x??"");if(typeof x==="number")s=String(M.round(x,6));else if(/^[\s]*[=@+\-\t\r]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"'};
    return "\uFEFF"+rows.map(row=>Array.from({length:rows[0].length},(_,i)=>val(row[i])).join(",")).join("\r\n");
  }
  function save(type){
    const r=report(),body=type==="csv"?csv(r):JSON.stringify(r,null,2);
    const n=el("a");n.href=URL.createObjectURL(new Blob([body],{type:type==="csv"?"text/csv;charset=utf-8":"application/json"}));
    n.download="叠绘对照_"+c.tab+"_"+Date.now()+"."+type;
    root.append(n);n.click();n.remove();setTimeout(()=>URL.revokeObjectURL(n.href),10000);$("download").close();
  }
  $("export").onclick=()=>{if(!busy&&c)$("download").showModal()};
  $("csv").onclick=()=>save("csv");$("json").onclick=()=>save("json");
  $("upload").onclick=()=>{
    $("importHint").textContent="只在本机读取。可以先选两版，之后只替换 B，留用相同的选框和目标。";
    $("importer").showModal();
  };
  $("go").onclick=async()=>{
    const files=[$("fileA").files[0],$("fileB").files[0]];
    const urls=[];
    $("go").disabled=true;
    try{
      if(files.some(f=>!f||!["image/png","image/jpeg","image/webp"].includes(f.type)||f.size>32*1024*1024))throw Error("请选择两张 32 MB 以内的 PNG、JPEG 或 WebP。");
      const imgs=[];
      for(const f of files){
        const url=URL.createObjectURL(f);urls.push(url);const i=await loadImage(url);
        if(i.naturalWidth*i.naturalHeight>48000000)throw Error("图片请控制在 4800 万像素以内。");
        imgs.push(fit(i,shrink(...size(i))).canvas.toDataURL());
      }
      const prior=cases.findLast(x=>x.file===files[0]);
      const reuse=prior&&prior.same&&prior.b.url!==imgs[1];
      if(prior?.b.url===imgs[1]){await load(prior)}
      else{
        const num=cases.filter(x=>x.file).length+1;
        const entry={tab:"自选 "+num,title:"自选图稿 "+num,file:files[0],source:"本机自选图片。图像大小和局部坐标见 JSON。",
          question:prior?.question||"能否说出画面主体？",brief:"先框选改动位置，也可以保护不该变化的区域。比较同一基线时保持 A 不动，只换 B。",
          a:{name:files[0].name,url:imgs[0]},b:{name:files[1].name,url:imgs[1]},rows:[],regions:[]};
        if(reuse)Object.assign(entry,{zones:structuredClone(prior.zones),goals:structuredClone(prior.goals),
          nextId:prior.nextId,region:prior.region,firstOnly:prior.firstOnly,threshold:prior.threshold});
        cases.push(entry);await load(entry);
      }
      $("importer").close();
    }catch(error){$("importHint").textContent=error.message||"图片无法解码"}
    finally{$("go").disabled=false;urls.forEach(x=>URL.revokeObjectURL(x))}
  };
  for(const n of root.querySelectorAll("[data-dismiss]"))n.onclick=()=>n.closest("dialog").close();
  $("close").hidden=!embedded;
  if(modal){
    $("close").onclick=()=>modal.close();
    modal.addEventListener("close",()=>{seq++;trial++;modal.remove()},{once:true});
  }
  load(cases.find(e=>e.initial)||cases[0]);
}
return {open};
})();
