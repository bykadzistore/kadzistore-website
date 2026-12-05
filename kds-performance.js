/* KADZI STORE V46 - bounded, screen-aware diagnostics with separated API and total startup timings.
 * Enable with ?kdsPerf=1. JS heap is not total tab memory.
 */
(()=>{
 'use strict';
 if(window.__kdsPerfMonitorLoaded)return;
 window.__kdsPerfMonitorLoaded=true;
 const data={
  fcp:null,lcp:null,domInteractive:null,domContentLoaded:null,load:null,
  longTasks:0,longTaskMax:0,apiCount:0,apiMs:0,apiBytes:0,
  resourceCount:0,resourceBytes:0,fps:null,lastTransition:null,tabMemoryBytes:null,tabMemoryChecked:false,custom:{}
 };
 const round=v=>Number.isFinite(v)?Math.round(v):null;
 const ms=v=>v==null?'—':Math.round(v)+' ms';
 const kb=v=>v==null?'—':(v/1024).toFixed(1)+' KB';
 const mb=v=>v==null?'—':v.toFixed(1)+' MB';
 const nav=performance.getEntriesByType('navigation')[0];
 if(nav){data.domInteractive=round(nav.domInteractive);data.domContentLoaded=round(nav.domContentLoadedEventEnd);data.load=round(nav.loadEventEnd);}
 const paint=()=>{const e=performance.getEntriesByType('paint').find(x=>x.name==='first-contentful-paint');if(e)data.fcp=round(e.startTime);};
 paint();
 const initialScreen=(()=>{const path=(location.pathname||'/').toLowerCase();return path.includes('market')?'market:home':path.includes('admin')?'admin:home':'page:home';})();
 const screenTimeline=[{at:0,name:initialScreen,count:0}];
 const seenResources=new Set();
 const seenQueue=[];
 let panel=null,toggle=null,open=false,fpsTimer=0,memoryTimer=0,tabMemoryBusy=false;
 function currentScreen(){return screenTimeline[screenTimeline.length-1];}
 function setScreen(name){
  const value=String(name||'screen').slice(0,70);
  const last=currentScreen();
  if(last&&last.name===value)return;
  const entry={at:performance.now(),name:value,count:0};
  screenTimeline.push(entry);
  if(screenTimeline.length>80)screenTimeline.splice(0,screenTimeline.length-80);
  data.lastTransition={label:value,ms:null};
  refreshPanel();
 }
 window.kdsPerfSetScreen=setScreen;
 function screenForTime(t){
  for(let i=screenTimeline.length-1;i>=0;i--)if(screenTimeline[i].at<=t)return screenTimeline[i];
  return screenTimeline[0];
 }
 function isApiResource(name){return /\/api(?:\/|\?|$)|supabase\.co\/functions\/v1\//i.test(String(name||''));}
 function addResource(e){
  const key=e.name+'|'+e.startTime+'|'+e.duration;
  if(seenResources.has(key))return;
  seenResources.add(key);seenQueue.push(key);
  if(seenQueue.length>3000){const old=seenQueue.shift();seenResources.delete(old);}
  data.resourceCount++;
  data.resourceBytes+=Number(e.transferSize||0);
  if(isApiResource(e.name)){
   data.apiCount++;
   data.apiMs+=Number(e.duration||0);
   data.apiBytes+=Number(e.transferSize||0);
   const owner=screenForTime(Number(e.startTime)||0);
   if(owner)owner.count++;
  }
 }
 try{const longObserver=new PerformanceObserver(list=>{for(const e of list.getEntries()){data.longTasks++;data.longTaskMax=Math.max(data.longTaskMax,e.duration||0);}refreshPanel();});longObserver.observe({type:'longtask',buffered:true});}catch(_){}
 try{const lcpObserver=new PerformanceObserver(list=>{for(const e of list.getEntries())data.lcp=round(e.startTime);refreshPanel();});lcpObserver.observe({type:'largest-contentful-paint',buffered:true});}catch(_){}
 try{const resourceObserver=new PerformanceObserver(list=>{for(const e of list.getEntries())addResource(e);refreshPanel();});resourceObserver.observe({type:'resource',buffered:true});}catch(_){for(const e of performance.getEntriesByType('resource'))addResource(e);}
 window.kdsPerfMark=(name,value)=>{
  if(typeof name==='string'&&Number.isFinite(Number(value))){data.custom[name]=round(Number(value));refreshPanel();}
 };
 function transition(label){const t=performance.now();requestAnimationFrame(()=>requestAnimationFrame(()=>{data.lastTransition={label:String(label||'Раздел'),ms:round(performance.now()-t)};refreshPanel();}));}
 document.addEventListener('click',event=>{
  const el=event.target?.closest?.('[data-go],[data-market-view],[data-admin-section],#adminMainNav button,#adminSectionNav button');
  if(!el)return;
  const name=el.dataset.go?'page:'+el.dataset.go:el.dataset.marketView?'market:'+el.dataset.marketView:el.dataset.adminSection?'admin:'+el.dataset.adminSection:'nav:'+el.textContent.trim().slice(0,24);
  setScreen(name);transition(name);
 },true);
 window.addEventListener('popstate',()=>setScreen('route:'+location.pathname));
 function snapshot(){
  const navEntry=performance.getEntriesByType('navigation')[0];
  const fcpEntry=performance.getEntriesByType('paint').find(x=>x.name==='first-contentful-paint');
  if(fcpEntry)data.fcp=round(fcpEntry.startTime);
  if(navEntry){data.domInteractive=round(navEntry.domInteractive);data.domContentLoaded=round(navEntry.domContentLoadedEventEnd);data.load=round(navEntry.loadEventEnd);}
  const mem=performance.memory;
  const heapMB=mem&&Number.isFinite(mem.usedJSHeapSize)?mem.usedJSHeapSize/1048576:null;
  const memoryLevel=heapMB==null?'unknown':heapMB<20?'good':heapMB<=45?'warn':'bad';
  const tabMB=data.tabMemoryBytes==null?null:data.tabMemoryBytes/1048576;
  const tabMemoryLevel=tabMB==null?'unknown':tabMB<120?'good':tabMB<=150?'warn':'bad';
  const conn=navigator.connection||navigator.mozConnection||navigator.webkitConnection;
  const adminMarks=Object.entries(data.custom).filter(([key])=>key.startsWith('admin-preload-')).slice(-3).map(([key,value])=>key.replace('admin-preload-','')+' '+ms(value)).join(' · ')||'—';
  const store=data.custom['store-data'];
  const storeApi=data.custom['store-api'];
  const bootstrapServer=data.custom['bootstrap-server'];
  const bootstrapPhases=Object.entries(data.custom).filter(([key])=>key.startsWith('bootstrap-phase-')).map(([key,value])=>key.replace('bootstrap-phase-','')+' '+ms(value)).join(' · ')||'—';
  const active=currentScreen();
  const preloadMarks=Object.entries(data.custom).filter(([key])=>key.startsWith('preload-')).map(([key,value])=>key.replace('preload-','')+' '+ms(value)).join(' · ')||'Ожидание фоновой загрузки';
  const warnings=[];
  if(storeApi!=null&&storeApi>2000)warnings.push('Store API > 2 000 мс');
  if(active&&active.count>10)warnings.push('Более 10 API-запросов на экран');
  if(memoryLevel==='bad')warnings.push('JS Heap > 45 МБ');
  if(memoryLevel==='warn')warnings.push('JS Heap 20-45 МБ');
  if(tabMemoryLevel==='bad')warnings.push('Память вкладки > 150 МБ');
  if(tabMemoryLevel==='warn')warnings.push('Память вкладки 120-150 МБ');
  return {
   fcp:ms(data.fcp),lcp:ms(data.lcp),dom:ms(data.domInteractive),load:ms(data.load),
   storeData:ms(storeApi??data.custom['public-store-data']),storeApi:ms(storeApi),
   storeReadyTotal:ms(store),bootstrapServer:ms(bootstrapServer),bootstrapPhases,
   profileReady:ms(data.custom['profile-ready']??data.custom['auth-ready']),
   authProfileRpc:ms(data.custom['auth-profile-rpc']),
   menuReady:ms(data.custom['menu-unlock']),marketData:ms(data.custom['market-bootstrap']),
   adminData:adminMarks,preloads:preloadMarks,long:`${data.longTasks} · max ${ms(round(data.longTaskMax))}`,
   memory:heapMB==null?'Браузер не раскрывает':mb(heapMB),memoryLevel,
   tabMemory:tabMB==null?(data.tabMemoryChecked?'Недоступно в этом браузере':'Ожидание замера'):mb(tabMB),tabMemoryLevel,
   api:`${data.apiCount} запросов · сумма ${ms(round(data.apiMs))} · ${kb(data.apiBytes)}`,
   screenCount:active?`${active.count} API · ${active.name}`:'—',
   warnings:warnings.length?warnings.join(' · '):'Пороговые предупреждения отсутствуют',
   resources:`${data.resourceCount} · ${kb(data.resourceBytes)}`,
   fps:data.fps==null?'Открой панель для замера':`${data.fps} FPS`,
   transition:data.lastTransition?`${data.lastTransition.label}: ${data.lastTransition.ms==null?'измеряется':ms(data.lastTransition.ms)}`:'—',
   connection:`${conn?.effectiveType||'тип неизвестен'}${conn?.saveData?' · экономия трафика':''}`,
   device:`${navigator.deviceMemory||'—'} GB RAM hint · ${navigator.hardwareConcurrency||'—'} CPU threads`
  };
 }
 function refreshPanel(){
  if(!panel||!open)return;
  const m=snapshot();
  for(const [key,value] of Object.entries(m)){
   const el=panel.querySelector('[data-metric="'+key+'"]');
   if(el)el.textContent=value;
  }
  const memoryEl=panel.querySelector('[data-metric="memory"]');
  if(memoryEl)memoryEl.dataset.level=m.memoryLevel;
  const tabMemoryEl=panel.querySelector('[data-metric="tabMemory"]');
  if(tabMemoryEl)tabMemoryEl.dataset.level=m.tabMemoryLevel;
  const warningEl=panel.querySelector('[data-metric="warnings"]');
  if(warningEl)warningEl.dataset.level=m.warnings==='Пороговые предупреждения отсутствуют'?'good':'bad';
 }
 function stopLiveSampling(){clearTimeout(fpsTimer);clearInterval(memoryTimer);fpsTimer=0;memoryTimer=0;}
 async function sampleTabMemory(){
  if(!open||tabMemoryBusy)return;
  const measure=performance.measureUserAgentSpecificMemory;
  if(typeof measure!=='function'){data.tabMemoryChecked=true;refreshPanel();return;}
  tabMemoryBusy=true;
  try{const result=await measure.call(performance);if(Number.isFinite(result?.bytes))data.tabMemoryBytes=result.bytes;}
  catch(_){data.tabMemoryChecked=true;}
  finally{data.tabMemoryChecked=true;tabMemoryBusy=false;refreshPanel();}
 }
 function sampleFps(){
  if(!open)return;
  let frames=0;const start=performance.now();
  const tick=now=>{if(!open)return;frames++;if(now-start>=1000){data.fps=Math.round(frames*1000/(now-start));refreshPanel();return;}requestAnimationFrame(tick);};
  requestAnimationFrame(tick);
  fpsTimer=setTimeout(()=>{if(open&&data.fps==null){data.fps=0;refreshPanel();}},1600);
 }
 function addMetric(host,label,key){
  const row=document.createElement('div');row.className='kds-perf-row'+(key==='warnings'?' kds-perf-warnings':'');
  const name=document.createElement('span');name.textContent=label;
  const value=document.createElement('b');value.dataset.metric=key;value.textContent='—';
  row.append(name,value);host.appendChild(row);
 }
 function init(){
  if(!new URLSearchParams(location.search).has('kdsPerf'))return;
  const style=document.createElement('style');
  style.textContent=`
  .kds-perf-toggle{position:fixed;z-index:100100;right:12px;bottom:100px;border:1px solid #ff6178;background:#17121a;color:#fff;border-radius:12px;padding:9px 12px;font:700 11px system-ui;box-shadow:0 5px 20px #0009}
  .kds-perf-panel{position:fixed;z-index:100101;right:10px;bottom:148px;width:min(380px,calc(100vw - 20px));max-height:min(75vh,680px);overflow:auto;background:#11141b;border:1px solid #ff617866;border-radius:16px;padding:13px;color:#f5f6fa;box-shadow:0 16px 50px #000d;font:12px/1.4 system-ui}
  .kds-perf-panel[hidden]{display:none}.kds-perf-head{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:9px}
  .kds-perf-head b{color:#ff8192;letter-spacing:.7px}.kds-perf-head button{background:#2b2028;color:#fff;border:1px solid #ffffff22;border-radius:8px;padding:5px 8px}
  .kds-perf-row{display:flex;justify-content:space-between;gap:12px;border-bottom:1px solid #ffffff12;padding:6px 0}.kds-perf-row span{color:#aab2c1;flex:1}.kds-perf-row b{text-align:right;font-variant-numeric:tabular-nums;max-width:68%;overflow-wrap:anywhere}
  .kds-perf-row b[data-level="good"]{color:#49e8aa}.kds-perf-row b[data-level="warn"]{color:#f2bd59}.kds-perf-row b[data-level="bad"]{color:#ff5268}
  .kds-perf-warnings b[data-level="good"]{color:#49e8aa}.kds-perf-warnings b[data-level="bad"]{color:#ff5268}
  .kds-perf-foot{color:#8e98a8;font-size:10px;margin-top:8px;line-height:1.5}`;
  document.head.appendChild(style);
  toggle=document.createElement('button');toggle.className='kds-perf-toggle';toggle.type='button';toggle.textContent='⚡ PERF';
  panel=document.createElement('section');panel.className='kds-perf-panel';panel.hidden=true;
  const head=document.createElement('div');head.className='kds-perf-head';
  const title=document.createElement('b');title.textContent='KADZI · PERFORMANCE';
  const close=document.createElement('button');close.type='button';close.textContent='Скрыть';
  close.onclick=()=>{open=false;panel.hidden=true;stopLiveSampling();};
  head.append(title,close);panel.appendChild(head);
  [['FCP','fcp'],['LCP','lcp'],['DOM ready','dom'],['Load event','load'],['Store data','storeData'],['Store ready total','storeReadyTotal'],['Store API','storeApi'],['Bootstrap server','bootstrapServer'],['Bootstrap phases','bootstrapPhases'],['Profile / auth ready','profileReady'],['Auth profile RPC','authProfileRpc'],['Menu unlocked','menuReady'],['Market bootstrap','marketData'],['Admin preloads','adminData'],['Background preloads','preloads'],['Long tasks','long'],['JS Heap memory','memory'],['Tab memory (if supported)','tabMemory'],['API, all screens','api'],['API requests, current screen','screenCount'],['Warnings','warnings'],['Resources','resources'],['Animation FPS','fps'],['Last section switch','transition'],['Network','connection'],['Device hint','device']].forEach(([label,key])=>addMetric(panel,label,key));
  const foot=document.createElement('div');foot.className='kds-perf-foot';
  foot.textContent='JS Heap: зелёный < 20 МБ · жёлтый 20-45 МБ · красный > 45 МБ. Память вкладки измеряется только в поддерживаемых браузерах: зелёный < 120 МБ · жёлтый 120-150 МБ · красный > 150 МБ. Сумма API-времени включает параллельные запросы.';
  panel.appendChild(foot);
  toggle.addEventListener('click',()=>{open=!open;panel.hidden=!open;if(open){data.fps=null;sampleFps();sampleTabMemory();memoryTimer=setInterval(()=>{refreshPanel();sampleTabMemory();},10000);refreshPanel();}else stopLiveSampling();});
  document.body.append(toggle,panel);refreshPanel();
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
 window.kdsPerformanceSnapshot=()=>snapshot();
})();
