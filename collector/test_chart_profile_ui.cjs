'use strict';
// Offline fixtures only. No collector data, credentials or Kiwoom requests.
const assert=require('node:assert/strict'),path=require('node:path');
let pw;try{pw=require('playwright');}catch{pw=require(path.join(path.dirname(process.execPath),'../node_modules/playwright'));}
const pages=['/','/volume','/themes','/investors','/volume-top','/amount-top','/recommendations','/observations'];
const frames=['minute','minute3','minute5','day','week','month'];
(async()=>{
 const browser=await pw.chromium.launch({headless:true,...(process.env.COLLECTOR_BROWSER_EXE?{executablePath:process.env.COLLECTOR_BROWSER_EXE}:{})});
 try{for(const pagePath of pages){
  const page=await browser.newPage({viewport:{width:1440,height:1000}}),errors=[];let requests=0;
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>{localStorage.setItem('collector-hero-chart','off');window.setInterval=()=>0;});
  await page.route('**/*',async route=>{
   const u=new URL(route.request().url()),p=u.pathname;
   if(!p.startsWith('/api/')){const file=p==='/'?'index.html':p.includes('.')?path.basename(p):p.slice(1)+'.html';return route.fulfill({path:path.join(__dirname,'web',file)});}
   requests++;
   if(route.request().method()!=='GET')assert.ok(['/api/open','/api/volume-top/collect','/api/amount-top/collect'].includes(p),'unexpected fixture write '+p);
   return route.fulfill({json:{identity:'fixture',now:'2026-11-27T16:00:00+09:00',day:'2026-11-27',token:'fixture',credentials:true,
    state:{},catalog:[],days:[],stocks:[],groups:[],profiles:{},notes:{},quotes:{},targets:[],preferred:'off',diagnostic:{state:'ready'},record:null}});
  });
  await page.goto('http://collector.test'+pagePath);await page.waitForTimeout(150);
  const type=['/','/volume','/themes'].includes(pagePath)?'classic':pagePath==='/investors'?'flow':'rank';
  const canvas=page.locator(type==='classic'?'#chart':type==='flow'?'#flow-chart':'#rank-canvas');
  await page.evaluate(type=>{
   window.fixtureType=type;
   window.fixtureBars=Array.from({length:100},(_,i)=>({ts:new Date(Date.UTC(2026,0,i+1)).toISOString().slice(0,10),open:100,high:120,low:80,close:i%2?110:90,volume:100+i,...Object.fromEntries([5,10,20,30,60,120,180,240,360,480].map(n=>['ma'+n,100+n/100]))}));
   window.fixturePaint=()=>{if(type==='classic')draw();else if(type==='flow')paintFlow();else rankDraw();};
   window.fixtureGeometry=()=>type==='classic'?chartGeometry:type==='flow'?flowChartGeometry:rankGeometry;
   window.fixtureRecord=()=>type==='flow'?flowChart:type==='rank'?rankRecord:record;
  },type);
  for(const period of frames){
   await page.evaluate(({type,period})=>{
    const data={day:'2026-11-27',frame:period,stock:{code:'123456',name:'검증종목'},bars:fixtureBars.map(b=>({...b,ts:period.startsWith('minute')?b.ts+' 09:00:00':b.ts}))};
    document.querySelector(type==='classic'?'#chart-frame':type==='flow'?'#flow-frame':'#rank-frame').value=period;
    if(type==='classic'){record=data;code=data.stock.code;frame=period;selected=data.bars.length-1;document.querySelector('#chart-empty').style.display='none';}
    else if(type==='flow'){flowChart=data;flowPick=data.stock;}
    else{rankRecord=data;rankCode=data.stock.code;rankDay=data.day;}
    fixturePaint();
   },{type,period});
   assert.deepEqual(await page.evaluate(()=>({count:fixtureGeometry().bars.length,bins:fixtureGeometry().profile.bins.length,total:fixtureGeometry().profile.total})),{count:60,bins:15,total:10170});
   assert.equal(await page.locator('#legend,#flow-legend,#rank-legend').filter({hasText:'매물대 3위'}).count(),1);
   const bands=await page.evaluate(()=>{
    const g=fixtureGeometry(),rects=[];
    const spy={save(){},restore(){},fillText(){},fillRect(x,y,w,h){rects.push({x,w,color:this.fillStyle});}};
    paintChartVolumeProfile(spy,g.profile,g.left,g.right,p=>p,g.top,g.bars.length);
    return {rects,left:g.left,right:g.right};
   });
   assert.equal(bands.rects.length,15);
   for(const b of bands.rects)assert.ok(Math.abs(b.x-bands.left)<1e-8 && b.w>0 && b.x+b.w<=bands.right+1e-8,'all bands extend right from the left edge');
   assert.ok(bands.rects.some(b=>Math.abs(b.x+b.w-bands.right)<1e-8),'largest band spans full chart width');
   assert.equal(new Set(bands.rects.map(b=>b.color)).size,4,'three rank colors and neutral gray');
   for(const color of ['rgba(202,138,4,.242)','rgba(124,58,237,.187)','rgba(15,118,110,.187)'])assert.equal(bands.rects.filter(b=>b.color===color).length,1);
   await canvas.scrollIntoViewIfNeeded();const box=await canvas.boundingBox();
   const target=await page.evaluate(()=>{const g=fixtureGeometry();return {x:g.x(20),y:(g.top+g.priceBottom)/2};});
   const before=requests;await page.mouse.move(box.x+target.x,box.y+target.y);await page.waitForTimeout(45);
   const tooltip=page.locator('.chart-tooltip:visible');await tooltip.waitFor();
   const cells=await tooltip.locator('.hover-grid>div').allTextContents();
   assert.match(cells[0],/시가100-9\.09%/);assert.match(cells[1],/고가120\+9\.09%/);
   assert.match(cells[2],/저가80-27\.27%/);assert.match(cells[3],/종가90-18\.18%/);
   assert.match(cells[4],/시가 대비 종가-10\.00%/);
   assert.equal(await tooltip.locator('.hover-grid small.change-down').first().evaluate(e=>getComputedStyle(e).color),'rgb(0, 87, 231)');
   assert.equal(await tooltip.locator('.hover-grid small.change-up').first().evaluate(e=>getComputedStyle(e).color),'rgb(230, 0, 18)');
   await page.mouse.move(box.x+target.x+await page.evaluate(()=>fixtureGeometry().step),box.y+target.y+5);await page.waitForTimeout(40);
   assert.match((await tooltip.locator('.hover-grid>div').allTextContents())[3],/종가110\+22\.22%/);
   const stable=await page.evaluate(type=>{
    const legend=document.querySelector('#legend,#flow-legend,#rank-legend'),first=legend.firstElementChild;
    const old=fixtureRecord(),next={...old,bars:[{...old.bars[0],ts:'1900-01-01',volume:0},...old.bars.map(b=>({...b}))]};
    if(type==='classic'){prepareChartRecord(next,old);record=next;selectMinute(selected+1,true);}
    else if(type==='flow')flowChart=next;else rankRecord=next;
    fixturePaint();fixturePaint();
    return {legendKept:first===legend.firstElementChild,text:document.querySelector('.chart-tooltip:not([hidden])')?.textContent};
   },type);
   assert.equal(stable.legendKept,true,'unchanged legend stays attached');
   assert.match(stable.text||'',/종가110\+22\.22%/,'hover follows timestamp through refreshed bar arrays');
   assert.equal(requests,before,'hover/profile never fetches data');
  }
  const math=await page.evaluate(()=>{
   const flat=chartVolumeProfile([{low:100,high:100,volume:50},{low:100,high:100,volume:75}]);
   const split=chartVolumeProfile([{low:10,high:20,volume:100},{low:20,high:20,volume:50}],2);
   const invalid=chartVolumeProfile([{low:10,high:20,volume:null},{low:10,high:20,volume:0},{low:20,high:10,volume:1}]);
   const rects=[],spy={save(){},restore(){},fillText(){},fillRect(x,y,w,h){rects.push({x,w,color:this.fillStyle});}};
   paintChartVolumeProfile(spy,{bins:[{low:10,high:11,volume:20},{low:11,high:12,volume:40},{low:12,high:13,volume:10},{low:13,high:14,volume:30}],total:100},0,100,p=>p,0,4);
   return {flat,split,invalid,rects};
  });
  assert.equal(math.flat.total,125);assert.equal(math.flat.bins.length,1);assert.equal(math.split.bins[0].volume,50);assert.equal(math.split.bins[1].volume,100);assert.equal(math.invalid,null);
  assert.deepEqual(math.rects.map(b=>b.w),[50,100,25,75]);
  assert.deepEqual(math.rects.map(b=>b.x),[0,0,0,0]);
  assert.deepEqual(math.rects.map(b=>b.color),['rgba(15,118,110,.187)','rgba(202,138,4,.242)','rgba(100,116,139,.099)','rgba(124,58,237,.187)']);
  await page.locator('#chart-volume-profile').uncheck();assert.equal(await page.evaluate(()=>fixtureGeometry().profile),null);
  await page.locator('#chart-volume-profile').check();
  // Snapshot must invalidate on in-place data edits as well as newly fetched arrays.
  assert.equal(await page.evaluate(()=>{fixtureRecord().bars.at(-1).volume+=50;fixturePaint();return fixtureGeometry().profile.total;}),10220);
  const before=requests;
  await canvas.scrollIntoViewIfNeeded();const box=await canvas.boundingBox();
  const coords=await page.evaluate(()=>{const g=fixtureGeometry();return {a:g.x(8),b:g.x(30),y:g.top+20};});
  await page.mouse.move(box.x+coords.a,box.y+coords.y);await page.mouse.down();await page.mouse.move(box.x+coords.b,box.y+coords.y+15,{steps:5});
  await page.waitForTimeout(40);await page.mouse.up();await page.waitForTimeout(40);
  assert.ok(await page.evaluate(()=>fixtureGeometry().bars.length<60),'drag zoom survives cache');
  assert.equal(requests,before);
  await page.locator('#zoom-reset').click();assert.equal(await page.evaluate(()=>fixtureGeometry().bars.length),60);
  // Drawings must not become baked into the cached candle bitmap.
  await page.getByRole('button',{name:'수평선',exact:true}).click();
  await canvas.scrollIntoViewIfNeeded();const drawingBox=await canvas.boundingBox();
  await page.mouse.click(drawingBox.x+coords.a,drawingBox.y+coords.y);await page.waitForTimeout(40);
  const drawingKey='collector.chart-drawings.v1.123456.month';
  assert.equal(await page.evaluate(key=>JSON.parse(localStorage.getItem(key)).length,drawingKey),1);
  await page.getByRole('button',{name:'지우개',exact:true}).click();
  await page.mouse.click(drawingBox.x+coords.a,drawingBox.y+coords.y);await page.waitForTimeout(40);
  assert.equal(await page.evaluate(key=>(JSON.parse(localStorage.getItem(key))||[]).length,drawingKey),0);
  await page.getByRole('button',{name:'봉 선택·확대',exact:true}).click();
  const missingBaseline=await page.evaluate(()=>{const g=fixtureGeometry(),bar=g.bars[0],canvas=document.querySelector('canvas'),box=document.querySelector('.chart-tooltip');positionChartHover(box,canvas,g,bar,undefined,g.top+20);return {text:box.textContent,rate:box.querySelector('.hover-grid small').textContent};});
  assert.match(missingBaseline.text,/비교 봉 없음/);
  assert.equal(missingBaseline.rate,'—');
  if(pagePath==='/'){
   const timing=await page.evaluate(()=>{
    const canvas=document.querySelector('#chart'),count=120;
    fixturePaint();let start=performance.now();for(let i=0;i<count;i++)fixturePaint();const warm=performance.now()-start;
    start=performance.now();for(let i=0;i<count;i++){chartBaseLayers.delete(canvas);fixturePaint();}const cold=performance.now()-start;
    return {iterations:count,cachedMs:Math.round(warm),redrawMs:Math.round(cold)};
   });console.log('RENDER_TIMING',JSON.stringify(timing));
  }
  if(process.env.CHART_PROFILE_SCREENSHOT&&pagePath==='/themes'){
   await page.evaluate(()=>collectorSetChartTitle(document.querySelector('#selected-name'),{code:'123456',name:'차트 검증용 합성 종목',rate:1}));
   await canvas.scrollIntoViewIfNeeded();const b=await canvas.boundingBox();
   await page.mouse.move(b.x+coords.b,b.y+coords.y+70);await page.waitForTimeout(60);
   await page.screenshot({path:process.env.CHART_PROFILE_SCREENSHOT,fullPage:true});
  }
  await page.setViewportSize({width:430,height:900});await page.evaluate(()=>fixturePaint());
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,'mobile overflow');
  assert.deepEqual(errors,[],pagePath+' page errors');
  console.log('PASS',pagePath,'six frames, profile totals, OHLC rates, colors, hover, zoom, cache invalidation, missing baseline, mobile');
  await page.close();
 }}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
