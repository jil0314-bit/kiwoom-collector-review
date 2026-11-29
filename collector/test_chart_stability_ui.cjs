'use strict';
// Synthetic responses only; no live collector data or Kiwoom traffic.
const assert=require('node:assert/strict'),path=require('node:path');
let pw;try{pw=require('playwright');}catch{pw=require(path.join(path.dirname(process.execPath),'../node_modules/playwright'));}
(async()=>{
 const browser=await pw.chromium.launch({headless:true,...(process.env.COLLECTOR_BROWSER_EXE?{executablePath:process.env.COLLECTOR_BROWSER_EXE}:{})});
 try{
  const page=await browser.newPage({viewport:{width:1844,height:1000}}),errors=[];
  const day='2026-11-27',stocks=Array.from({length:100},(_,i)=>({code:String(100000+i),name:'안정성검증종목'+i,rank:i+1,rate:15,price:110,status:'saved',count:100,first:day+' 09:00:00',last:day+' 15:30:00',pre:0,regular:100,after:0}));
  let quoteRate=15;
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>{localStorage.setItem('collector-hero-chart','off');window.setInterval=()=>0;});
  await page.route('**/*',async route=>{
   const u=new URL(route.request().url()),p=u.pathname;
   if(!p.startsWith('/api/'))return route.fulfill({path:path.join(__dirname,'web',p==='/'?'index.html':path.basename(p))});
   const data={identity:'fixture',now:day+'T16:00:00+09:00',day,token:'fixture',credentials:true,state:{message:'fixture'},
    catalog:[{day,kind:'latest',phase:'final'}],days:[],stocks,groups:[],profiles:{},notes:{},quotes:{},targets:[],preferred:'off',diagnostic:{state:'ready'},record:null,revision:'fixture',ranking_at:day+'T15:30:00+09:00',kind:'final'};
   if(p==='/api/chart')Object.assign(data,{live:true,frame:u.searchParams.get('frame'),stock:stocks.find(s=>s.code===u.searchParams.get('code')),fetched_at:day+'T16:00:00+09:00',quote:{price:110,rate:quoteRate},chart_notice:'fixture',bars:Array.from({length:100},(_,i)=>({ts:new Date(Date.UTC(2026,7,i+1)).toISOString().slice(0,10),open:100,high:120,low:80,close:110,volume:100+i}))});
   if(p==='/api/notes/latest')data.notes=Object.fromEntries(stocks.map(s=>[s.code,{day,code:s.code,text:'기존 메모 유지 검증',revision:'fixture'}]));
   if(p==='/api/notes')data.reasons={infostock:{items:{}},news:{items:{}},history:{}};
   return route.fulfill({json:data});
  });
  await page.goto('http://collector.test/');await page.waitForFunction(()=>typeof record!=='undefined'&&record?.bars?.length&&!loading);
  await page.locator('#stocks .collector-memo-toggle').first().waitFor();await page.waitForTimeout(350);
  const layout=await page.evaluate(()=>{const a=document.querySelector('.workspace>aside').getBoundingClientRect(),b=document.querySelector('.workspace>article').getBoundingClientRect();return {gap:Math.round(b.bottom-a.bottom),height:a.height};});
  await page.evaluate(()=>{window.savedRow=document.querySelector('#stocks .stock-row');document.querySelector('#stocks').scrollTop=900;window.savedScroll=document.querySelector('#stocks').scrollTop;});
  await page.evaluate(()=>refresh());await page.waitForTimeout(250);
  const refreshed=await page.evaluate(()=>({same:savedRow===document.querySelector('#stocks .stock-row'),scrollDelta:document.querySelector('#stocks').scrollTop-savedScroll}));
  const canvas=page.locator('#chart');await canvas.scrollIntoViewIfNeeded();const box=await canvas.boundingBox();
  const point=await page.evaluate(()=>({x:chartGeometry.x(20),y:chartGeometry.top+100}));
  await page.mouse.move(box.x+point.x,box.y+point.y);await page.waitForTimeout(60);
  await page.evaluate(()=>{window.savedLegend=document.querySelector('#legend span');window.hoverTime=record.bars[hover.index].ts;});
  await page.evaluate(()=>selectStock(code,null,true));await page.waitForTimeout(200);
  const refreshedChart=await page.evaluate(()=>({hoverKept:!!hover&&record.bars[hover.index]?.ts===hoverTime,legendKept:savedLegend===document.querySelector('#legend span')}));
  console.log('STABILITY',JSON.stringify({layout,refreshed,refreshedChart}));
  if(!process.env.CHART_STABILITY_DIAG){
   assert.ok(Math.abs(layout.gap)<=2,'list reaches chart panel bottom');assert.equal(refreshed.same,true,'unchanged polling keeps list nodes');assert.equal(refreshed.scrollDelta,0,'polling preserves list scroll');
   assert.equal(refreshedChart.hoverKept,true,'background refresh preserves inspected candle');assert.equal(refreshedChart.legendKept,true,'hover does not rebuild legend');
   if(process.env.CHART_STABILITY_SCREENSHOT)await page.screenshot({path:process.env.CHART_STABILITY_SCREENSHOT,fullPage:true});
   await page.locator('#stocks .collector-memo-toggle').nth(8).focus();
   await page.evaluate(()=>{window.focusedMemo=document.activeElement;refresh();});await page.waitForTimeout(250);
   assert.equal(await page.evaluate(()=>document.activeElement===focusedMemo),true,'memo focus survives unchanged polling');
   // Reconcile a changed price without replacing unaffected rows or resetting scroll.
   await page.evaluate(()=>{window.unchangedRow=document.querySelectorAll('#stocks .stock-row')[5];liveQuotes['100000']={price:120,rate:20};renderStocks();});
   assert.equal(await page.evaluate(()=>document.querySelectorAll('#stocks .stock-row')[5]===unchangedRow),true);
   assert.match(await page.locator('#stocks .stock-row').first().textContent(),/120원/);
   assert.equal(await page.evaluate(()=>{
    const list=document.createElement('div'),make=()=>{const row=document.createElement('div');row.dataset.stockCode='100000';row.textContent='duplicate';return row;};
    collectorReconcileRows(list,[make(),make()]);const first=list.children[0],second=list.children[1];collectorReconcileRows(list,[make(),make()]);
    return list.children.length===2&&list.children[0]===first&&list.children[1]===second;
   }),true,'duplicate stock codes in separate list entries remain distinct');
   await page.locator('#inline-memo').evaluate(e=>e.closest('details').open=true);
   await page.waitForTimeout(120);
   assert.ok(await page.evaluate(()=>Math.abs(document.querySelector('.workspace>aside').getBoundingClientRect().bottom-document.querySelector('.workspace>article').getBoundingClientRect().bottom)<2));
   await page.locator('#inline-memo-text').fill('아직 저장하지 않은 개인 메모');
   await page.evaluate(()=>refresh());await page.waitForTimeout(160);
   assert.equal(await page.locator('#inline-memo-text').inputValue(),'아직 저장하지 않은 개인 메모');
   await page.setViewportSize({width:430,height:900});await page.waitForTimeout(120);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
   assert.equal(await page.locator('.workspace>aside').evaluate(e=>e.style.height),'');
  }
  assert.deepEqual(errors,[]);
  console.log('PASS chart/list stability and memo preservation');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
