
const tg=window.Telegram?.WebApp; tg?.ready(); tg?.expand();
const initData=window.__kdsAuthSession?.access_token?"kds-web-session":"";
function adminAuthHeaders(extra={}){
 const token=window.__kdsAuthSession?.access_token||"";
 if(!token)throw new Error("Веб-сессия не найдена. Войди на kadzistore.com заново.");
 return {...extra,"Authorization":"Bearer "+token};
}
let allOrders=[], filter="all", allProducts=[], selectedProductIds=new Set();
const labels={awaiting_fulfillment:"Оплачено",processing:"В обработке",in_delivery:"В доставке",delivering:"В доставке",shipping:"В доставке",fulfilled:"Выполнено",refunded:"Возврат",cancelled:"Отменено"};
const money=v=>new Intl.NumberFormat("ru-RU",{minimumFractionDigits:0,maximumFractionDigits:1}).format(Number(v||0))+" ₽";
function parseRubInput(v){const raw=String(v??"").trim().replace(/\s/g,"").replace(",", ".");if(!/^\d+(?:\.\d)?$/.test(raw))return NaN;return Number(raw);}
function validRubAmount(v,allowZero=false){return Number.isFinite(v)&&(allowZero?v>=0:v>0)&&v<=100000000&&Math.abs(v*10-Math.round(v*10))<1e-7;}
function normalizeProductInstructionUrls(product){
 const source=Array.isArray(product?.delivery_instruction_urls)?product.delivery_instruction_urls:(product?.delivery_instruction_url?[product.delivery_instruction_url]:[]);
 return [...new Set(source.map(x=>String(x||"").trim()).filter(Boolean))].slice(0,10);
}
function readProductInstructionUrls(){
 const values=[...document.querySelectorAll("[data-product-instruction-url]")].map(el=>String(el.value||"").trim()).filter(Boolean);
 return [...new Set(values)];
}
function renderProductInstructionFields(values){
 const host=document.getElementById("pDeliveryInstructionList");if(!host)return;
 const list=(Array.isArray(values)?values:(values?[values]:[])).map(x=>String(x||"").trim()).slice(0,10);
 if(!list.length)list.push("");
 host.innerHTML=list.map((url,i)=>'<div class="kds-instruction-row"><div><div class="kds-instruction-count">ССЫЛКА '+(i+1)+' / 10</div><input type="url" data-product-instruction-url placeholder="https://drive.google.com/..." value="'+esc(url)+'"></div><button type="button" data-remove-product-instruction="'+i+'" aria-label="Удалить ссылку">Удалить</button></div>').join("");
 host.querySelectorAll("[data-remove-product-instruction]").forEach(button=>button.addEventListener("click",()=>{
  const next=readProductInstructionUrls();const index=Number(button.dataset.removeProductInstruction);const rows=[...host.querySelectorAll("[data-product-instruction-url]")];
  const rowValue=String(rows[index]?.value||"").trim();
  if(rowValue){const first=next.indexOf(rowValue);if(first>=0)next.splice(first,1);}
  if(!next.length)next.push("");renderProductInstructionFields(next);
 }));
 const add=document.getElementById("addDeliveryInstruction");if(add)add.disabled=list.length>=10;
}
document.getElementById("addDeliveryInstruction")?.addEventListener("click",()=>{
 const current=[...document.querySelectorAll("[data-product-instruction-url]")].map(el=>el.value);
 if(current.length>=10)return;
 current.push("");renderProductInstructionFields(current);
 document.querySelector("#pDeliveryInstructionList .kds-instruction-row:last-child [data-product-instruction-url]")?.focus();
});
async function api(method="GET",body,section){
 const url="/api/web/admin?api=1"+(section?"&section="+encodeURIComponent(section):"");
 const r=await fetch(url,{method,cache:"no-store",headers:adminAuthHeaders({"Content-Type":"application/json"}),body:body?JSON.stringify(body):undefined});
 const d=await r.json(); if(!r.ok)throw new Error(d.error||"Ошибка запроса"); return d;
}

const KDS_SUPPORT_API=location.origin+'/api/supabase/functions/v1/kds-support';
let supportAdminTickets=[],supportAdminSelected=null;
const supportStatusLabels={open:"Открыт",in_progress:"В работе",waiting_user:"Ожидает пользователя",closed:"Закрыт · можно открыть",closed_final:"Закрыт окончательно"};
const supportCategoryLabels={order:"Проблема с заказом",payment:"Проблема с платежом",account:"Проблема с аккаунтом",other:"Другое"};
async function supportAdminRequest(action,payload={}){
 const r=await fetch(KDS_SUPPORT_API,{method:"POST",cache:"no-store",headers:adminAuthHeaders({"Content-Type":"application/json"}),body:JSON.stringify({action,...payload})});
 const d=await r.json().catch(()=>({}));
 if(!r.ok)throw new Error(d.message||d.error||"Ошибка запроса поддержки");
 return d;
}
function supportAdminDate(value){try{return new Date(value).toLocaleString("ru-RU",{timeZone:"Europe/Moscow",hourCycle:"h23",day:"2-digit",month:"2-digit",year:"numeric",hour:"2-digit",minute:"2-digit"});}catch(_){return "—";}}
function renderSupportAdminStats(){
 const host=document.getElementById("supportAdminStats");if(!host)return;
 const all=supportAdminTickets.length,open=supportAdminTickets.filter(x=>["open","in_progress"].includes(x.status)).length,waiting=supportAdminTickets.filter(x=>x.status==="waiting_user").length;
 host.innerHTML='<div class="stat"><small>В выборке</small><strong>'+all+'</strong></div><div class="stat"><small>Открытые / в работе</small><strong>'+open+'</strong></div><div class="stat"><small>Ожидают пользователя</small><strong>'+waiting+'</strong></div>';
}
function renderSupportAdminList(){
 const host=document.getElementById("supportAdminList");if(!host)return;
 if(!supportAdminTickets.length){host.innerHTML='<div class="empty">Обращений пока нет.</div>';renderSupportAdminStats();return;}
 host.innerHTML=supportAdminTickets.map(t=>'<button type="button" class="order" data-support-admin-open="'+esc(t.id)+'" style="width:100%;text-align:left;cursor:pointer;margin:8px 0"><div class="top"><div><div class="number">'+esc(t.ticket_code)+' · '+esc(t.topic)+'</div><div class="meta">'+esc(t.user_nickname||"KADZI User")+' · '+esc(supportCategoryLabels[t.category]||t.category)+(t.order_reference?' · Заказ/лот: '+esc(t.order_reference):'')+'</div></div><span class="status">'+esc(supportStatusLabels[t.status]||t.status)+'</span></div><div class="meta" style="margin-top:8px">Обновлено: '+supportAdminDate(t.last_message_at||t.updated_at)+'</div></button>').join('');
 renderSupportAdminStats();
}
async function loadSupportAdmin(){
 const host=document.getElementById("supportAdminList");if(!host)return;
 host.innerHTML='<div class="notice">Загружаю обращения…</div>';
 try{
  const status=document.getElementById("supportAdminStatusFilter")?.value||"";
  const category=document.getElementById("supportAdminCategoryFilter")?.value||"";
  const data=await supportAdminRequest("admin_list",{status,category});supportAdminTickets=data.tickets||[];renderSupportAdminList();
 }catch(error){host.innerHTML='<div class="notice error">'+esc(error.message)+'</div>';}
}
async function openSupportAdminTicket(ticketId){
 const detail=document.getElementById("supportAdminDetail");
 try{
  const d=await supportAdminRequest("get_ticket",{ticket_id:ticketId});supportAdminSelected=d.ticket;
  const t=d.ticket;
  document.getElementById("supportAdminDetailTitle").textContent=t.ticket_code+" · "+t.topic;
  document.getElementById("supportAdminMeta").textContent=(t.user_nickname||supportAdminTickets.find(x=>x.id===t.id)?.user_nickname||"KADZI User")+" · "+(supportCategoryLabels[t.category]||t.category)+(t.role?" · "+(t.role==="buyer"?"Покупатель":"Продавец"):"")+(t.order_reference?" · Заказ/лот: "+t.order_reference:"")+" · Создано: "+supportAdminDate(t.created_at)+" · Статус: "+(supportStatusLabels[t.status]||t.status);
  const deviceInfo=document.getElementById("supportAdminDeviceInfo");
  if(deviceInfo){const fp=t.device_fingerprint||"—",deviceId=t.device_id||"—",ua=t.user_agent||"—";deviceInfo.innerHTML='<div class="number">Техническая информация</div><div class="muted" style="margin-top:7px">IP-адрес: <b>'+esc(t.ip_address||"Не определён")+'</b></div><div class="muted">Device ID: <code style="overflow-wrap:anywhere">'+esc(deviceId)+'</code></div><div class="muted">Device Fingerprint (SHA-256): <code style="overflow-wrap:anywhere">'+esc(fp)+'</code></div><div class="muted">Устройство: '+esc([t.device_type,t.device_model].filter(Boolean).join(" · ")||"Не определено")+'</div><div class="muted">Браузер: '+esc([t.browser_name,t.browser_version].filter(Boolean).join(" ")||"Не определён")+'</div><div class="muted">ОС: '+esc([t.os_name,t.os_version].filter(Boolean).join(" ")||"Не определена")+'</div><div class="muted">User-Agent: <details><summary>Показать</summary><pre style="white-space:pre-wrap;overflow-wrap:anywhere;font-size:11px">'+esc(ua)+'</pre></details></div><div class="muted">Согласие на сбор: '+(t.device_privacy_accepted_at?supportAdminDate(t.device_privacy_accepted_at):"Нет данных")+' · срок хранения: до 90 дней</div>'+(t.device_screen||t.device_timezone?'<div class="muted">Экран / часовой пояс: '+esc([t.device_screen,t.device_timezone].filter(Boolean).join(" · "))+'</div>':'')+'<div class="muted" style="margin-top:9px"><b>Совпадения с другими обращениями:</b> '+(Array.isArray(t.technical_matches)&&t.technical_matches.length?t.technical_matches.map(x=>esc(x.ticket_code)+' · '+esc(x.signals.join(", "))).join('<br>'):'Не обнаружены')+'</div><p class="muted" style="margin-top:8px">Fingerprint и IP являются техническими сигналами, а не доказательством личности. Не блокируй аккаунт только по совпадению этих данных.</p>';}
  const messages=document.getElementById("supportAdminMessages");
  messages.innerHTML=(d.messages||[]).map(m=>{const attachments=Array.isArray(m.attachments)?m.attachments.filter(x=>x&&x.url).slice(0,3):[];const media=attachments.length?'<div class="kds-support-attachments">'+attachments.map(x=>'<a href="'+esc(x.url)+'" target="_blank" rel="noopener noreferrer"><img src="'+esc(x.url)+'" alt="Вложение пользователя" loading="lazy"></a>').join('')+'</div>':'';return '<article class="kds-support-message '+(m.sender_role==="admin"?"admin":m.sender_role==="user"?"mine":"")+'"><p>'+esc(m.message)+'</p>'+media+'<small>'+(m.sender_role==="admin"?"Поддержка":m.sender_role==="user"?"Пользователь":"Система")+' · '+supportAdminDate(m.created_at)+'</small></article>';}).join("")||'<div class="empty">Сообщений пока нет.</div>';
  messages.scrollTop=messages.scrollHeight;
  document.getElementById("supportAdminReplyForm").hidden=t.status==="closed_final";
  document.getElementById("supportAdminReplyMessage").textContent="";
  document.getElementById("supportAdminStatusMessage").textContent=t.status==="closed_final"?"Это окончательно закрытое обращение. Для продолжения администратор должен сначала открыть его снова.":"";
  detail.hidden=false;detail.scrollIntoView({behavior:"smooth",block:"start"});
 }catch(error){alert(error.message);}
}
async function setSupportAdminStatus(status){
 if(!supportAdminSelected)return;
 const message=document.getElementById("supportAdminStatusMessage");
 try{
  const d=await supportAdminRequest("admin_set_status",{ticket_id:supportAdminSelected.id,status});
  supportAdminSelected=d.ticket;message.textContent="Статус изменён: "+(supportStatusLabels[status]||status);
  await loadSupportAdmin();await openSupportAdminTicket(supportAdminSelected.id);
 }catch(error){message.textContent=error.message;}
}
function bindSupportAdmin(){
 document.getElementById("supportAdminReload")?.addEventListener("click",loadSupportAdmin);
 document.getElementById("supportAdminStatusFilter")?.addEventListener("change",loadSupportAdmin);
 document.getElementById("supportAdminCategoryFilter")?.addEventListener("change",loadSupportAdmin);
 document.getElementById("supportAdminCloseDetail")?.addEventListener("click",()=>{document.getElementById("supportAdminDetail").hidden=true;});
 document.getElementById("supportAdminList")?.addEventListener("click",e=>{const button=e.target.closest("[data-support-admin-open]");if(button)openSupportAdminTicket(button.dataset.supportAdminOpen);});
 document.getElementById("supportAdminDetail")?.addEventListener("click",e=>{const button=e.target.closest("[data-support-admin-status]");if(button)setSupportAdminStatus(button.dataset.supportAdminStatus);});
 document.getElementById("supportAdminReplyForm")?.addEventListener("submit",async e=>{
  e.preventDefault();if(!supportAdminSelected)return;
  const input=document.getElementById("supportAdminReply"),button=document.getElementById("supportAdminSend"),message=document.getElementById("supportAdminReplyMessage"),text=input.value.trim();if(!text)return;
  button.disabled=true;message.textContent="Отправляем ответ…";
  try{const d=await supportAdminRequest("admin_reply",{ticket_id:supportAdminSelected.id,message:text});supportAdminSelected=d.ticket;input.value="";message.textContent="Ответ отправлен.";await loadSupportAdmin();await openSupportAdminTicket(supportAdminSelected.id);}
  catch(error){message.textContent=error.message;}finally{button.disabled=false;}
 });
}
function esc(s){return String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
function setDropdown(id,options,value){const input=document.getElementById(id),wrap=input.closest(".dropdown"),menu=wrap.querySelector(".dropdown-menu");const selected=options.find(x=>String(x.value)===String(value));input.value=selected?selected.label:"";input.dataset.value=selected?selected.value:"";menu.innerHTML=options.map(x=>'<button type="button" class="dropdown-option '+(selected&&String(selected.value)===String(x.value)?'active':'')+'" data-option-value="'+esc(x.value)+'">'+esc(x.label)+'</button>').join("")||'<div class="muted" style="padding:10px">Нет вариантов</div>';}
document.addEventListener("click",e=>{const option=e.target.closest("[data-option-value]");if(option){const wrap=option.closest(".dropdown"),input=wrap.querySelector("input"),id=input.id;input.dataset.value=option.dataset.optionValue;input.value=option.textContent.trim();wrap.classList.remove("open");wrap.dispatchEvent(new CustomEvent("dropdown-change",{bubbles:true}));if(id==="inventoryProduct")renderInventoryPlans();return;}const wrap=e.target.closest(".dropdown");document.querySelectorAll(".dropdown.open").forEach(x=>{if(x!==wrap)x.classList.remove("open")});if(wrap){wrap.classList.toggle("open");}});
function render(){
 const rows=allOrders.filter(o=>filter==="all"||o.status===filter);
 document.getElementById("orders").innerHTML=rows.length?rows.map(o=>{
 const u=o.kds_users||{}, who=adminKadziNicknames[u.id||o.user_id]||o.seller_nickname||"Покупатель", kadziId=o.kadzi_id||formatAdminKadziId(u.id||o.user_id);
 let acts="";
 if(o.status==="awaiting_fulfillment")acts='<button class="primary" data-act="start" data-id="'+o.id+'">Взять в работу</button><button class="warn" data-act="refund" data-id="'+o.id+'">Отменить и вернуть</button>';
 if(o.status==="processing")acts='<button class="primary" data-act="dispatch" data-id="'+o.id+'">Передать в доставку</button><button class="warn" data-act="refund" data-id="'+o.id+'">Отменить и вернуть</button>';
 if(o.status==="in_delivery")acts='<button class="good" data-act="fulfill" data-id="'+o.id+'">Выдать товар</button><button class="warn" data-act="refund" data-id="'+o.id+'">Отменить и вернуть</button>';
 return '<section class="order"><div class="top"><div><div class="number">Заказ #'+esc(o.order_number)+'</div><div class="meta"><b>'+esc(who)+'</b><br>KADZI ID: '+esc(kadziId)+' · Telegram: '+esc(u.username?'@'+u.username:'—')+'<br>Telegram ID: '+esc(u.telegram_user_id||"—")+'</div></div><span class="status '+esc(o.status)+'">'+esc(labels[o.status]||o.status)+'</span></div><div><b>'+esc(o.product_name)+'</b> · '+esc(o.duration_label)+'</div><div class="top" style="margin-top:9px"><span class="meta">'+new Date(o.created_at).toLocaleString("ru-RU",{timeZone:"Europe/Moscow",hourCycle:"h23"})+'</span><span class="price">'+money(o.amount_rub)+'</span></div>'+(o.cancellation_reason?'<div class="meta">Причина: '+esc(o.cancellation_reason)+'</div>':"")+'<div class="actions">'+acts+'</div></section>';
 }).join(""):'<div class="empty">Заказов в этом разделе пока нет</div>';
 document.getElementById("sNew").textContent=allOrders.filter(o=>o.status==="awaiting_fulfillment").length;
 document.getElementById("sWork").textContent=allOrders.filter(o=>["processing","in_delivery"].includes(o.status)).length;
 document.getElementById("sDone").textContent=allOrders.filter(o=>o.status==="fulfilled").length;
}
async function load(){
 const el=document.getElementById("orders");el.innerHTML='<div class="notice">Загружаю…</div>';
 try{const d=await api();allOrders=d.orders||[];await loadAdminKadziNicknames(allOrders.map(o=>o.kds_users?.id||o.user_id));render();document.getElementById("updated").textContent="Обновлено: "+new Date().toLocaleTimeString("ru-RU",{timeZone:"Europe/Moscow",hourCycle:"h23"});}
 catch(e){el.innerHTML='<div class="notice error">'+esc(e.message)+'</div>';document.getElementById("updated").textContent="Не удалось загрузить данные";}
}
const analyticsResetAt=new Date("2026-12-17T16:38:55.907006Z");let analyticsOrders=[],analyticsAudit={},analyticsMarketOrders=[],analyticsMarketListings=[];
function renderAnalytics(){
 const range=document.getElementById("analyticsRange").value,now=new Date();let start=null;
 if(range!=="all"){start=new Date(now);if(range==="today")start.setHours(0,0,0,0);else start.setDate(start.getDate()-Number(range));}
 const rows=analyticsOrders.filter(o=>new Date(o.created_at)>=analyticsResetAt&&(!start||new Date(o.created_at)>=start));
 const valid=rows.filter(o=>!["cancelled","refunded"].includes(o.status));
 const refunded=rows.filter(o=>["cancelled","refunded"].includes(o.status));
 const marketRows=analyticsMarketOrders.filter(o=>new Date(o.created_at)>=analyticsResetAt&&(!start||new Date(o.created_at)>=start));
 const marketValid=marketRows.filter(o=>!['cancelled','refunded'].includes(String(o.status||'').toLowerCase()));
 const marketCancelled=marketRows.filter(o=>['cancelled','refunded'].includes(String(o.status||'').toLowerCase()));
 const marketDone=marketRows.filter(o=>['delivered','completed','confirmed','fulfilled'].includes(String(o.status||'').toLowerCase()));
 const marketTurnover=marketValid.reduce((n,o)=>n+Number(o.total_rub||0),0);
 // KADZI marketplace commission is the actual difference between buyer total and seller payout.
 const marketCommission=marketValid.reduce((n,o)=>n+Math.max(0,Number(o.total_rub||0)-Number(o.seller_total_rub||0)),0);
 const marketPaymentFee=marketValid.reduce((n,o)=>n+Number(o.total_rub||0)*0.01,0);
 const marketNetProfit=marketCommission-marketPaymentFee;
 const put=(id,value)=>{const el=document.getElementById(id);if(el)el.textContent=value;};
 const revenue=valid.reduce((n,o)=>n+Number(o.amount_rub||0),0);
 const combinedTurnover=revenue+marketTurnover,combinedOrders=valid.length+marketValid.length;
 const combinedDone=valid.filter(o=>['completed','fulfilled','delivered','confirmed'].includes(String(o.status||'').toLowerCase())).length+marketDone.length;
 const combinedCancelled=refunded.length+marketCancelled.length;
 put('anCombinedTurnover',money(combinedTurnover));put('anCombinedOrders',combinedOrders);put('anCombinedDone',combinedDone);put('anCombinedCancelled',combinedCancelled);
 put('anMarketTurnover',money(marketTurnover));put('anMarketOrders',marketValid.length);put('anMarketDone',marketDone.length);put('anMarketCancelled',marketCancelled.length);
 put('anMarketListings',analyticsMarketListings.filter(x=>String(x.status||'').toLowerCase()==='active'&&new Date(x.created_at)>=analyticsResetAt).length);
 const sellers=new Set(analyticsMarketListings.filter(x=>new Date(x.created_at)>=analyticsResetAt).map(x=>x.seller_id||x.user_id||x.telegram_user_id).filter(Boolean));put('anMarketSellers',sellers.size||'—');
 const known=valid.filter(o=>o.cost_rub!==null&&o.cost_rub!==undefined);
 const cost=known.reduce((n,o)=>n+Number(o.cost_rub||0),0);
 const knownRevenue=known.reduce((n,o)=>n+Number(o.amount_rub||0),0);
 const shopPaymentFee=knownRevenue*.01;
 const netProfit=knownRevenue-cost-shopPaymentFee,netMargin=knownRevenue?netProfit/knownRevenue*100:0;
 const combinedNetProfit=netProfit+marketNetProfit;
 put('anShopNetProfit',money(Math.round(netProfit*10)/10));
 put('anMarketCommission',money(Math.round(marketCommission*10)/10));
 put('anMarketPaymentFee',money(Math.round(marketPaymentFee*10)/10));
 put('anMarketNetProfit',money(Math.round(marketNetProfit*10)/10));
 put('anCombinedNetProfit',money(Math.round(combinedNetProfit*10)/10));
 document.getElementById("anRevenue").textContent=money(Math.round(revenue*10)/10);
 document.getElementById("anProfit").textContent=money(Math.round((knownRevenue-cost)*10)/10);
 document.getElementById("anCost").textContent=money(Math.round(cost*10)/10);
 document.getElementById("anCount").textContent=valid.length;
 document.getElementById("anAverage").textContent=money(valid.length?Math.round(revenue/valid.length*10)/10:0);
 document.getElementById("anRefunds").textContent=refunded.length;
 document.getElementById("anNetProfit").textContent=known.length?money(Math.round(netProfit*10)/10):"—";
 document.getElementById("anNetMargin").textContent=known.length?netMargin.toFixed(2)+"%":"—";
 document.getElementById("anMissingCost").textContent=valid.length-known.length;
 const byProduct=new Map(),byGame=new Map();
 for(const o of valid){const amount=Number(o.amount_rub||0),c=o.cost_rub==null?null:Number(o.cost_rub),profit=c==null?null:amount-c-amount*.01,name=o.product_name||"Без названия",game=o.kds_product_plans?.kds_products?.game_category||"Не указана";for(const [map,key] of [[byProduct,name],[byGame,game]]){const x=map.get(key)||{count:0,revenue:0,profit:0,known:0};x.count++;x.revenue+=amount;if(profit!==null){x.profit+=profit;x.known++;}map.set(key,x);}}
 const listHtml=map=>[...map.entries()].sort((a,b)=>b[1].revenue-a[1].revenue).map(([name,x])=>'<div class="planline" style="display:flex;justify-content:space-between;gap:10px"><span><b>'+esc(name)+'</b><br><small class="muted">'+x.count+' заказов · себестоимость известна: '+x.known+'</small></span><span style="text-align:right">'+money(Math.round(x.revenue*10)/10)+'<br><small class="muted">чистая прибыль '+(x.known?money(Math.round(x.profit*10)/10):'—')+'</small></span></div>').join("")||'<div class="empty">Нет продаж за период</div>';
 document.getElementById("analyticsProducts").innerHTML=listHtml(byProduct);
 document.getElementById("analyticsGames").innerHTML=listHtml(byGame);
 document.getElementById("analyticsRecent").innerHTML=rows.slice(0,20).map(o=>'<div class="planline"><b>#'+esc(o.order_number)+'</b> · '+esc(o.product_name)+' · '+money(o.amount_rub)+' · закупка '+(o.cost_rub==null?'<span class="error">не зафиксирована</span>':money(o.cost_rub))+' · '+esc(labels[o.status]||o.status)+'<br><small class="muted">'+new Date(o.created_at).toLocaleString("ru-RU",{timeZone:"Europe/Moscow",hourCycle:"h23"})+'</small></div>').join("")||'<div class="empty">Заказов нет</div>';
 const checks=[['Выполненные заказы без выдачи',analyticsAudit.fulfilled_without_delivery],['Заказы без корректной записи списания',analyticsAudit.purchase_journal_mismatch],['Возвраты без корректной записи журнала',analyticsAudit.refund_journal_mismatch],['Несовпадения баланса с журналом',analyticsAudit.balance_mismatches],['Оценки без выполненной покупки',analyticsAudit.ratings_without_purchase],['Заказы без зафиксированной себестоимости',analyticsAudit.missing_cost]];
 document.getElementById("analyticsAudit").innerHTML=checks.map(([label,count])=>'<div class="planline" style="display:flex;justify-content:space-between;gap:10px"><span>'+label+'</span><b style="color:'+(Number(count||0)===0?'#37c978':'#ff8292')+'">'+Number(count||0)+'</b></div>').join("")+'<div class="meta">Комиссия оплаты в расчёте: 1%. Магазин: цена продажи − закупка − комиссия оплаты. Маркетплейс: фактическая комиссия KADZI (сумма покупателя − выплата продавцу) − 1% комиссии оплаты. Общая прибыль — сумма чистой прибыли магазина и маркетплейса. Заказы без закупочной цены не включаются в точную прибыль магазина.</div>';
}
async function loadAnalytics(){const el=document.getElementById("analyticsRecent");el.textContent="Загрузка…";try{const [d,mo,ml]=await Promise.all([api("GET",null,"analytics"),marketAdminApi("GET",null,"admin_orders"),marketAdminApi("GET",null,"admin_listings")]);analyticsOrders=d.orders||[];analyticsAudit=d.audit||{};analyticsMarketOrders=mo.orders||[];analyticsMarketListings=ml.listings||[];renderAnalytics();}catch(e){el.textContent="Ошибка: "+e.message;}}
async function loadBroadcastHistory(){const el=document.getElementById("broadcastHistory");if(!el)return;try{const d=await api("GET",null,"broadcasts");el.innerHTML=(d.broadcasts||[]).map(x=>'<div class="planline">'+new Date(x.created_at).toLocaleString("ru-RU",{timeZone:"Europe/Moscow",hourCycle:"h23"})+' · '+esc(x.audience)+' · Telegram: '+x.telegram_sent+'/'+x.recipients+' · Ошибок: '+x.telegram_failed+'</div>').join("")||'<div class="empty">Рассылок пока нет</div>';}catch(e){el.textContent=e.message;}}
async function loadAnnouncements(){const el=document.getElementById("announcementsList");el.innerHTML='<div class="notice">Загрузка…</div>';try{const d=await api("GET",null,"announcements");const rows=d.announcements||[];el.innerHTML=rows.length?rows.map(a=>'<article class="product"><div class="ann-preview">'+(a.image_url?'<img src="'+esc(a.image_url)+'" alt="">':'')+'<div class="ann-preview-content"><div class="ann-meta">'+(a.display_type==="banner"?'БАННЕР':'КАРТОЧКА')+' · ПОРЯДОК '+esc(a.sort_order??0)+'</div><div class="product-head"><b>'+esc(a.title)+'</b><span class="status">'+(a.is_active?'Опубликовано':'Скрыто')+'</span></div><div class="muted">'+esc(a.body)+'</div><div class="muted">Кнопок: '+(Array.isArray(a.buttons)?a.buttons.length:0)+'</div></div></div><div class="actions"><button class="primary" data-ann-edit="'+esc(a.id)+'">Изменить</button><button data-ann-toggle="'+esc(a.id)+'" data-active="'+(a.is_active?'true':'false')+'">'+(a.is_active?'Скрыть':'Опубликовать')+'</button><button class="warn" data-ann-delete="'+esc(a.id)+'">Удалить</button></div></article>').join(''):'<div class="empty">Объявлений пока нет</div>';window.kdsAnnouncements=rows;}catch(e){el.innerHTML='<div class="notice error">'+esc(e.message)+'</div>';}}
function openAnnouncement(a){a=a||{};document.getElementById("announcementEditorTitle").textContent=a.id?"Редактирование объявления":"Новое объявление";document.getElementById("aId").value=a.id||"";document.getElementById("aType").value=a.display_type||"card";document.getElementById("aTitle").value=a.title||"";document.getElementById("aBody").value=a.body||"";document.getElementById("aImage").value=a.image_url||"";document.getElementById("aSort").value=a.sort_order??0;const buttons=Array.isArray(a.buttons)?a.buttons:[];for(let i=1;i<=4;i++){const b=buttons[i-1]||{};document.getElementById("aBtnLabel"+i).value=b.label||"";document.getElementById("aBtnUrl"+i).value=b.url||"";}document.getElementById("announcementMsg").textContent="";document.getElementById("broadcastInApp").checked=false;document.getElementById("broadcastTelegram").checked=false;document.getElementById("broadcastAudience").value="app_users";document.getElementById("broadcastIds").value="";document.getElementById("broadcastIdsWrap").style.display="none";document.getElementById("announcementEditor").classList.remove("hide");document.getElementById("announcementEditor").scrollIntoView({behavior:"smooth",block:"start"});}
document.getElementById("newAnnouncement").onclick=()=>openAnnouncement();document.getElementById("cancelAnnouncement").onclick=()=>document.getElementById("announcementEditor").classList.add("hide");document.getElementById("reloadAnnouncements").onclick=loadAnnouncements;
async function saveAnnouncementRecord(){
 const msg=document.getElementById("announcementMsg"),title=document.getElementById("aTitle").value.trim(),body=document.getElementById("aBody").value.trim(),image=document.getElementById("aImage").value.trim(),sort=Number(document.getElementById("aSort").value);
 if(!title||!body)throw new Error("Заполни заголовок и текст");
 if(!Number.isSafeInteger(sort)||sort<0||sort>99999)throw new Error("Порядок должен быть целым числом от 0 до 99999");
 if(image&&!/^https:\/\//i.test(image))throw new Error("Ссылка на изображение должна начинаться с https://");
 const buttons=[];
 for(let i=1;i<=4;i++){const label=document.getElementById("aBtnLabel"+i).value.trim(),url=document.getElementById("aBtnUrl"+i).value.trim();if(!label&&!url)continue;if(!label||!url)throw new Error("Для каждой кнопки заполни и текст, и ссылку");if(!/^https:\/\//i.test(url)&&url!=="/support")throw new Error("Ссылка должна начинаться с https:// или быть внутренним адресом /support");buttons.push({label,url});}
 const result=await api("POST",{action:"save_announcement",id:document.getElementById("aId").value||undefined,title,body,display_type:document.getElementById("aType").value,image_url:image||null,buttons,sort_order:sort});
 document.getElementById("aId").value=result.id;
 await loadAnnouncements();
 return result.id;
}
document.getElementById("saveAnnouncement").onclick=async()=>{const btn=document.getElementById("saveAnnouncement"),msg=document.getElementById("announcementMsg");btn.disabled=true;try{await saveAnnouncementRecord();document.getElementById("announcementEditor").classList.add("hide");msg.textContent="Объявление сохранено";}catch(e){msg.textContent=e.message;}finally{btn.disabled=false;}};
document.getElementById("broadcastAudience").onchange=()=>{document.getElementById("broadcastIdsWrap").style.display=document.getElementById("broadcastAudience").value==="selected"?"block":"none";};
document.getElementById("saveAndBroadcastAnnouncement").onclick=async()=>{
 const btn=document.getElementById("saveAndBroadcastAnnouncement"),msg=document.getElementById("announcementMsg");
 const send_in_app=document.getElementById("broadcastInApp").checked,send_telegram=document.getElementById("broadcastTelegram").checked,audience=document.getElementById("broadcastAudience").value;
 if(!send_in_app&&!send_telegram){msg.textContent="Выбери хотя бы один канал уведомления";return;}
 let telegram_ids=[];
 if(audience==="selected"){telegram_ids=document.getElementById("broadcastIds").value.split(/[\s,;]+/).map(x=>Number(x.trim())).filter(x=>Number.isSafeInteger(x)&&x>0);if(!telegram_ids.length){msg.textContent="Укажи Telegram ID получателей";return;}}
 btn.disabled=true;
 try{
  const announcement_id=await saveAnnouncementRecord();
  const result=await api("POST",{action:"broadcast_announcement",announcement_id,audience,send_in_app,send_telegram,telegram_ids});
  msg.textContent="Объявление сохранено. Уведомления в приложении: "+result.in_app_created+" · Telegram отправлено: "+result.telegram_sent+" · Ошибок Telegram: "+result.telegram_failed;
  await loadBroadcastHistory();
 }catch(e){msg.textContent="Ошибка: "+e.message;}
 finally{btn.disabled=false;}
};
document.getElementById("announcementsList").onclick=async e=>{const edit=e.target.closest("[data-ann-edit]"),toggle=e.target.closest("[data-ann-toggle]"),del=e.target.closest("[data-ann-delete]");const rows=window.kdsAnnouncements||[];if(edit){openAnnouncement(rows.find(x=>x.id===edit.dataset.annEdit));return;}try{if(toggle)await api("POST",{action:"toggle_announcement",id:toggle.dataset.annToggle,is_active:toggle.dataset.active!=="true"});if(del){if(!confirm("Удалить объявление без возможности восстановления?"))return;await api("POST",{action:"delete_announcement",id:del.dataset.annDelete});}if(toggle||del)await loadAnnouncements();}catch(err){alert(err.message);}};
let categoryRows=[];
function catalogKey(v){return String(v??"").trim().toLocaleLowerCase("ru");}
function categoriesForGame(gameName){
 const key=catalogKey(gameName);
 const game=allGames.find(g=>catalogKey(g.id)===key||catalogKey(g.name)===key||catalogKey(g.slug)===key);
 if(!game)return categoryRows.filter(c=>[c.game_name,c.game_slug,c.game_category,c.game_id,c.gameId].some(v=>catalogKey(v)===key));
 const ids=new Set([game.id,game.game_id,game.slug].filter(v=>v!=null).map(catalogKey));
 const names=new Set([game.name,game.slug].filter(Boolean).map(catalogKey));
 return categoryRows.filter(c=>ids.has(catalogKey(c.game_id??c.gameId??c.game))||names.has(catalogKey(c.game_name??c.game_slug??c.game_category)));
}
function categoryById(id){return categoryRows.find(c=>c.id===id);}
function syncCategoryParent(){const type=document.getElementById("categoryType").value,gameId=document.getElementById("categoryGame").dataset.value||"",sections=categoriesForGame(gameId).filter(c=>c.node_type==="section");document.getElementById("categoryParentWrap").classList.toggle("hide",type!=="subcategory");setDropdown("categoryParent",sections.map(c=>({value:c.id,label:c.display_name})),document.getElementById("categoryParent").dataset.value||sections[0]?.id||"");}
function renderCategoryList(){const gameId=document.getElementById("categoryGame").dataset.value||"",rows=categoriesForGame(gameId),el=document.getElementById("categoryList");if(!rows.length){el.innerHTML='<div class="empty">Для этой игры пока нет элементов каталога.</div>';return;}const sections=rows.filter(c=>c.node_type==="section"),children=rows.filter(c=>c.node_type!=="section");const line=c=>{const parent=categoryById(c.parent_id);const typeLabel=c.node_type==="section"?"Раздел":c.node_type==="subcategory"?"Подраздел":"Фильтр";return '<div class="planline" style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap"><span><b>'+esc(c.display_name)+'</b><br><small class="muted">'+typeLabel+(parent?' · '+esc(parent.display_name):'')+' · Значение: '+esc(c.category_value)+'</small></span><div class="actions"><button data-category-edit="'+esc(c.id)+'">Изменить</button><button data-category-toggle="'+esc(c.id)+'" data-active="'+(c.is_active?'true':'false')+'">'+(c.is_active?'Скрыть':'Включить')+'</button><button class="warn" data-category-delete="'+esc(c.id)+'">Удалить</button></div></div>';};el.innerHTML=sections.map(c=>line(c)+children.filter(x=>x.parent_id===c.id).map(x=>'<div style="margin-left:16px">'+line(x)+'</div>').join("")).join("")+children.filter(x=>!x.parent_id).map(line).join("");}
async function loadCategories(){
 const d=await api("GET",null,"categories");
 categoryRows=Array.isArray(d.categories)?d.categories:(Array.isArray(d.data?.categories)?d.data.categories:[]);
 renderCategoryList();
 syncProductSections();
 syncProductSubcategories();
 syncProductPlatforms();
 syncCategoryParent();
}
function syncProductSections(preferred){const game=document.getElementById("pGame").value,rows=categoriesForGame(game).filter(c=>c.node_type==="section"&&(c.is_active===true||c.is_active==="true"||c.is_active===1)),current=preferred??document.getElementById("pSection").dataset.value??"",opts=rows.map(c=>({value:c.category_value,label:c.display_name})),chosen=opts.some(x=>x.value===current)?current:(opts.find(x=>x.value==="Донат")?.value||opts[0]?.value||"");setDropdown("pSection",opts,chosen);syncProductSubcategories();}
function syncProductSubcategories(preferred){const game=document.getElementById("pGame").value,section=document.getElementById("pSection").dataset.value||"",parent=categoriesForGame(game).find(c=>c.node_type==="section"&&c.category_value===section),rows=categoriesForGame(game).filter(c=>c.node_type==="subcategory"&&c.parent_id===parent?.id&&(c.is_active===true||c.is_active==="true"||c.is_active===1)),current=preferred??document.getElementById("pSubcategory").dataset.value??"";const opts=[{value:section,label:"Без подраздела"},...rows.map(c=>({value:c.category_value,label:c.display_name}))],chosen=opts.some(x=>x.value===current)?current:(opts[0]?.value||"");setDropdown("pSubcategory",opts,chosen);}
function syncProductPlatforms(preferred){const game=document.getElementById("pGame").value,filters=categoriesForGame(game).filter(c=>c.node_type==="filter"&&(c.is_active===true||c.is_active==="true"||c.is_active===1)),select=document.getElementById("pPlatform"),current=preferred??select.value;const choices=filters.length?filters:[{category_value:"Android",display_name:"ANDROID"},{category_value:"iOS",display_name:"iOS"},{category_value:"PC",display_name:"PC"}];select.innerHTML=choices.map(c=>'<option value="'+esc(c.category_value)+'">'+esc(c.display_name)+'</option>').join("");if(choices.some(c=>c.category_value===current))select.value=current;else if(choices.length)select.value=choices[0].category_value;}
function applyProductListSearch(){
 const input=document.getElementById("productListSearch"),list=document.getElementById("productsList"),count=document.getElementById("productListSearchCount");
 if(!input||!list||!count)return;
 const q=String(input.value||"").trim().toLocaleLowerCase("ru"),cards=Array.from(list.querySelectorAll(".product"));
 let shown=0;
 for(const card of cards){const hay=String(card.dataset.productSearch||"").toLocaleLowerCase("ru"),match=!q||hay.includes(q);card.hidden=!match;if(match)shown++;}
 count.textContent=q?`Найдено: ${shown} из ${allProducts.length}`:`Всего товаров: ${allProducts.length}`;
}
const productListSearch=document.getElementById("productListSearch");
if(productListSearch)productListSearch.addEventListener("input",applyProductListSearch);
function renderProductQuickPicker(query){
 const picker=document.getElementById("productQuickPicker"),input=document.getElementById("productQuickSearch"),list=document.getElementById("productQuickOptions"),hint=document.getElementById("productQuickHint");
 if(!picker||!input||!list||!hint)return;
 const q=String(query??input.value??"").trim().toLocaleLowerCase("ru");
 const matches=(allProducts||[]).filter(p=>{
  const hay=[p.name,p.slug,p.game_category,p.platform,p.catalog_section,p.subcategory,p.description].filter(Boolean).join(" ").toLocaleLowerCase("ru");
  return !q||hay.includes(q);
 }).slice(0,60);
 list.innerHTML=matches.length?matches.map(p=>'<button type="button" class="kds-product-option" role="option" data-quick-edit-product="'+esc(p.id)+'"><b>'+esc(p.name||"Без названия")+'</b><small>'+esc([p.game_category,p.platform,p.catalog_section||p.subcategory,p.slug].filter(Boolean).join(" · "))+'</small></button>').join(""):'<div class="kds-product-empty">Ничего не найдено. Измени запрос.</div>';
 hint.textContent=allProducts.length?("Товаров в каталоге: "+allProducts.length+". Показано: "+matches.length):"Товары не найдены.";
 if(q||document.activeElement===input)picker.classList.add("open");
}
const productQuickSearch=document.getElementById("productQuickSearch");
if(productQuickSearch){
 productQuickSearch.addEventListener("focus",()=>renderProductQuickPicker());
 productQuickSearch.addEventListener("input",()=>renderProductQuickPicker());
 productQuickSearch.addEventListener("keydown",e=>{if(e.key==="Escape"){document.getElementById("productQuickPicker")?.classList.remove("open");productQuickSearch.blur();}});
 document.getElementById("productQuickOptions").addEventListener("click",e=>{
  const option=e.target.closest("[data-quick-edit-product]");if(!option)return;
  const product=allProducts.find(p=>String(p.id)===String(option.dataset.quickEditProduct));if(!product)return;
  productQuickSearch.value=product.name||"";
  document.getElementById("productQuickPicker").classList.remove("open");
  openEditor(product);
 });
 document.addEventListener("click",e=>{const picker=document.getElementById("productQuickPicker");if(picker&&!picker.contains(e.target))picker.classList.remove("open");});
}
async function loadProducts(){
 const el=document.getElementById("productsList");el.innerHTML='<div class="notice">Загружаю товары…</div>';
 try{
  const d=await api("GET",null,"products");allProducts=d.products||[];renderProductQuickPicker();const gd=await api("GET",null,"games");allGames=gd.games||[];const gameSelect=document.getElementById("pGame"),currentGame=gameSelect.value;gameSelect.innerHTML=allGames.map(g=>`<option>${esc(g.name)}</option>`).join("");if(allGames.some(g=>g.name===currentGame))gameSelect.value=currentGame;await loadCategories();setDropdown("categoryGame",allGames.map(g=>({value:g.id,label:g.name})),document.getElementById("categoryGame").dataset.value||allGames[0]?.id||"");renderCategoryList();syncCategoryParent();
  if(!allProducts.length){el.innerHTML='<div class="empty">Товаров пока нет</div>';return;}
  el.innerHTML=allProducts.map(p=>{
   const plans=p.kds_product_plans||p.plans||[];
   const instructionUrls=normalizeProductInstructionUrls(p);
   const searchText=[p.name,p.slug,p.game_category,p.platform,p.catalog_section,p.subcategory].filter(Boolean).join(" ").toLocaleLowerCase("ru");
   return '<article class="product" data-product-search="'+esc(searchText)+'"><div class="product-head"><div><b>'+esc(p.name)+'</b><div class="muted">'+esc(p.description||"")+'</div><div class="muted">Игра: '+esc(p.game_category||"—")+' · Раздел: '+esc((p.catalog_section||p.subcategory||"—")+(p.subcategory&&p.subcategory!==(p.catalog_section||"")?" / "+p.subcategory:""))+' · Платформа: '+esc(p.platform||"—")+' · Сортировка: '+esc(p.sort_order??0)+'</div><div class="muted">Инструкции: '+(instructionUrls.length?esc(instructionUrls.length)+' ссылок':'Ссылки не добавлены')+'</div><div class="muted">Файл инструкции: '+(p.delivery_instruction_file_path?'Прикреплён':'Не добавлен')+'</div></div><span class="status">'+(p.is_active?'Активен':'Скрыт')+'</span></div>'+
   plans.map(x=>'<div class="planline">'+esc(x.duration_label||x.name||x.title||"Тариф")+' · '+esc(x.duration_days)+' дн. · '+(x.discount_price_rub!=null?'<s style="color:#a99eaa">'+money(x.price_rub??x.price??0)+'</s> <b style="color:#68e9ae">'+money(x.discount_price_rub)+'</b> <span class="notice-pill">СКИДКА</span>':'<b>'+money(x.price_rub??x.price??0)+'</b>')+' · '+(x.is_active?'Активен':'Выключен')+'</div>').join("")+
   '<div class="actions"><button class="primary" data-edit="'+esc(p.id)+'">Полное редактирование</button><button data-quick-product="'+esc(p.id)+'">Быстрые настройки</button><button class="warn" data-toggle="'+esc(p.id)+'" data-active="'+(p.is_active?'true':'false')+'">'+(p.is_active?'Скрыть':'Активировать')+'</button></div></article>';
  }).join("");
  el.querySelectorAll(".product").forEach((card,i)=>{const p=allProducts[i];if(!p)return;const head=card.querySelector(".product-head");if(head&&!head.querySelector("[data-product-select]")){const label=document.createElement("label");label.style.cssText="display:flex;gap:8px;align-items:center;margin-bottom:8px";label.innerHTML='<input class="bulk-check" type="checkbox" data-product-select="'+esc(p.id)+'" '+(selectedProductIds.has(p.id)?'checked':'')+'> <b>Выбрать товар</b>';head.prepend(label);if(p.notice_status&&String(p.notice_status).trim().toLocaleLowerCase("ru-RU")!=="на обновлении"){const badge=document.createElement("span");badge.className="notice-pill";badge.textContent=p.notice_status;head.appendChild(badge);}}});
  applyProductListSearch();
 }catch(e){el.innerHTML='<div class="notice error">'+esc(e.message)+'</div>';}
}
function openEditor(p){
 p=p||{};document.getElementById("productEditor").classList.remove("hide");
 document.getElementById("editorTitle").textContent=p.id?"Редактирование товара":"Новый товар";
 document.getElementById("pId").value=p.id||"";document.getElementById("pName").value=p.name||"";document.getElementById("pSlug").value=p.slug||"";
 document.getElementById("pSubtitle").value=p.subtitle||"";document.getElementById("pDescription").value=p.description||"";document.getElementById("pGame").value=p.game_category||"Oxide Survival Island";syncProductSections(p.catalog_section||(p.subcategory==="Софт"?"Ключи":p.subcategory)||"Донат");syncProductSubcategories(p.subcategory==="Софт"?"Ключи":(p.subcategory||p.catalog_section||""));syncProductPlatforms(p.platform==="Android NROOT"?"Android":(p.platform||"Android"));document.getElementById("pImage").value=p.image_url||"";
 document.getElementById("pFeatures").value=Array.isArray(p.features)?p.features.join("; "):(p.features||"");
 document.getElementById("pSort").value=p.sort_order??0;renderProductInstructionFields(normalizeProductInstructionUrls(p));
 document.getElementById("pDeliveryInstructionFilePath").value=p.delivery_instruction_file_path||"";
 const certFileWrap=document.getElementById("pCertificateInstructionFileWrap"),certFileInput=document.getElementById("pDeliveryInstructionFile"),certFileCurrent=document.getElementById("pCertificateInstructionFileCurrent"),certFileMsg=document.getElementById("pCertificateInstructionFileMsg"),certFileButton=document.getElementById("uploadCertificateInstructionFile");
 const isSharedCertificate=p.slug==="ios-certificates"&&p.platform==="iOS";
 document.getElementById("pDeliveryInstructionLabel").textContent=isSharedCertificate?"Инструкции для всех iOS-игр (до 10 ссылок)":"Инструкции к выдаче (до 10 ссылок)";
 document.getElementById("pDeliveryInstructionHint").textContent=isSharedCertificate?"До 10 ссылок будут показываться в заказе общего iOS-сертификата из любого игрового раздела.":"Все добавленные ссылки будут показаны покупателю в заказе после выдачи товара.";
 certFileWrap.classList.toggle("hide",!isSharedCertificate);
 certFileInput.value="";certFileMsg.textContent="";
 certFileCurrent.textContent=p.delivery_instruction_file_path?("Прикреплён: "+p.delivery_instruction_file_path.split("/").pop()):"Файл ещё не прикреплён.";
 certFileButton.disabled=!p.id;certFileButton.textContent=p.id?"Загрузить файл инструкции":"Сначала сохрани общий товар";
 document.getElementById("pActive").checked=p.is_active!==false;
 const plans=p.kds_product_plans||p.plans||[];
 document.getElementById("pPlans").value=plans.map(x=>(x.duration_label||x.name||x.title||"Тариф")+" | "+(x.duration_days||30)+" | "+(x.price_rub??x.price??0)+" | "+(x.is_active===false?"off":"on")).join("; ");document.getElementById("pCosts").value=plans.map(x=>x.purchase_price_rub??"").join("; ");document.getElementById("pDiscounts").value=plans.map(x=>x.discount_price_rub??"").join("; ");document.getElementById("pNoticeStatus").value=p.notice_status||"";document.getElementById("pNoticeText").value=p.notice_text||"";
 document.getElementById("productMsg").textContent="";
 document.getElementById("productEditor").scrollIntoView({behavior:"smooth",block:"start"});
}

document.getElementById("pGame").addEventListener("change",()=>{syncProductSections();syncProductPlatforms();});
document.getElementById("pSection").addEventListener("dropdown-change",()=>syncProductSubcategories());
document.getElementById("categoryGame").addEventListener("dropdown-change",()=>{renderCategoryList();syncCategoryParent();});
document.getElementById("categoryType").onchange=syncCategoryParent;
document.getElementById("addCategory").onclick=async()=>{
 const gameId=document.getElementById("categoryGame").dataset.value||"",type=document.getElementById("categoryType").value,name=document.getElementById("newCategoryName").value.trim(),value=document.getElementById("newCategoryValue").value.trim()||name,parentId=type==="subcategory"?(document.getElementById("categoryParent").dataset.value||null):null,msg=document.getElementById("categoryMsg"),id=document.getElementById("categoryEditId").value||undefined,applyAll=document.getElementById("categoryAllGames").checked&&!id;
 if(!gameId||!name||!value){msg.textContent="Выбери игру и укажи название элемента.";return;}
 if(type==="subcategory"&&!parentId){msg.textContent="Для подраздела выбери родительский раздел.";return;}
 try{
  const baseParent=parentId?categoryById(parentId):null;
  const gamesToSave=applyAll?allGames:allGames.filter(g=>g.id===gameId);
  let saved=0,skipped=0;
  for(const game of gamesToSave){
   let targetParent=null;
   if(type==="subcategory"){
    const parent=categoryRows.find(c=>c.game_id===game.id&&c.node_type==="section"&&c.category_value===(baseParent?.category_value||""));
    if(!parent){skipped++;continue;}
    targetParent=parent.id;
   }
   await api("POST",{action:"save_category",id:id&&!applyAll?id:undefined,game_id:game.id,parent_id:targetParent,node_type:type,category_value:value,display_name:name,sort_order:Number(document.getElementById("categorySort").value)||0});
   saved++;
  }
  if(!saved)throw new Error("Не найден родительский раздел в выбранных играх.");
  document.getElementById("newCategoryName").value="";document.getElementById("newCategoryValue").value="";document.getElementById("categoryEditId").value="";document.getElementById("categoryAllGames").disabled=false;document.getElementById("categoryAllGames").checked=false;document.getElementById("categoryType").disabled=false;document.getElementById("categoryParent").disabled=false;document.getElementById("addCategory").textContent="＋ Добавить элемент";document.getElementById("cancelCategoryEdit").classList.add("hide");document.getElementById("categoryAllGames").checked=false;
  msg.textContent=skipped?`Добавлено для ${saved} игр, пропущено ${skipped}: нет такого родительского раздела.`:`Сохранено для ${saved} ${saved===1?"игры":"игр"}.`;
  await loadCategories();
 }catch(e){msg.textContent="Ошибка: "+e.message;}
};
document.getElementById("cancelCategoryEdit").onclick=()=>{document.getElementById("categoryEditId").value="";document.getElementById("categoryAllGames").disabled=false;document.getElementById("categoryAllGames").checked=false;document.getElementById("categoryType").disabled=false;document.getElementById("categoryParent").disabled=false;document.getElementById("newCategoryName").value="";document.getElementById("newCategoryValue").value="";document.getElementById("addCategory").textContent="＋ Добавить элемент";document.getElementById("cancelCategoryEdit").classList.add("hide");};
document.getElementById("reloadCategories").onclick=loadCategories;
document.getElementById("categoryList").onclick=async e=>{const edit=e.target.closest("[data-category-edit]"),toggle=e.target.closest("[data-category-toggle]"),del=e.target.closest("[data-category-delete]");const msg=document.getElementById("categoryMsg");try{if(edit){const c=categoryById(edit.dataset.categoryEdit);if(!c)return;document.getElementById("categoryEditId").value=c.id;document.getElementById("categoryAllGames").checked=false;document.getElementById("categoryAllGames").disabled=true;document.getElementById("categoryType").value=c.node_type;document.getElementById("categoryType").disabled=true;document.getElementById("categoryParent").disabled=true;document.getElementById("newCategoryName").value=c.display_name;document.getElementById("newCategoryValue").value=c.category_value;document.getElementById("categorySort").value=c.sort_order;syncCategoryParent();if(c.parent_id)setDropdown("categoryParent",categoryRows.filter(x=>x.game_id===c.game_id&&x.node_type==="section").map(x=>({value:x.id,label:x.display_name})),c.parent_id);document.getElementById("addCategory").textContent="Сохранить изменения";document.getElementById("cancelCategoryEdit").classList.remove("hide");return;}if(toggle){await api("POST",{action:"toggle_category",category_id:toggle.dataset.categoryToggle,is_active:toggle.dataset.active!=="true"});await loadCategories();}if(del){if(!confirm("Удалить этот элемент каталога? Товары и ключи не удаляются. Если элемент используется товарами, сначала перенеси их или скрой элемент."))return;await api("POST",{action:"delete_category",category_id:del.dataset.categoryDelete});await loadCategories();}}catch(err){msg.textContent="Ошибка: "+err.message;}};
document.getElementById("saveProduct").onclick=async()=>{
 const msg=document.getElementById("productMsg"),btn=document.getElementById("saveProduct");
 const plans=document.getElementById("pPlans").value.split(";").map(x=>x.trim()).filter(Boolean).map(line=>{
  const a=line.split("|").map(x=>x.trim());return {duration_label:a[0],duration_days:Number(a[1]),price_rub:parseRubInput(a[2]),is_active:(a[3]||"on").toLowerCase()!=="off"};
 });
 if(!document.getElementById("pName").value.trim()){msg.textContent="Укажи название товара";return;}
  if(!document.getElementById("pDescription").value.trim()){msg.textContent="Укажи описание товара";return;}
  if(!/^[a-z0-9][a-z0-9-]{1,63}$/.test(document.getElementById("pSlug").value.trim().toLowerCase())){msg.textContent="Укажи корректный slug латиницей";return;}
 const costs=document.getElementById("pCosts").value.split(";").map(x=>x.trim());if(!plans.length||costs.length!==plans.length||plans.some((p,i)=>!p.duration_label||!Number.isInteger(p.duration_days)||p.duration_days<=0||!validRubAmount(p.price_rub)||costs[i]===""||!validRubAmount(parseRubInput(costs[i]),true))){msg.textContent="Укажи закупочную цену для каждого тарифа в том же порядке.";return;}plans.forEach((p,i)=>p.purchase_price_rub=parseRubInput(costs[i]));
 const discountsRaw=document.getElementById("pDiscounts").value.trim();const discounts=discountsRaw===""?plans.map(()=>""):document.getElementById("pDiscounts").value.split(";").map(x=>x.trim());if(discounts.length!==plans.length){msg.textContent="Укажи скидочные цены в том же порядке, что и тарифы. Без скидки оставь позицию пустой.";return;}for(let i=0;i<plans.length;i++){const raw=discounts[i];if(raw===""){plans[i].discount_price_rub=null;continue;}const sale=parseRubInput(raw);if(!validRubAmount(sale)||sale>=plans[i].price_rub){msg.textContent="Скидочная цена должна быть положительной и ниже обычной цены тарифа №"+(i+1)+".";return;}plans[i].discount_price_rub=sale;}
 const deliveryInstructionUrls=readProductInstructionUrls();if(deliveryInstructionUrls.length>10||deliveryInstructionUrls.some(url=>!/^https:\/\//i.test(url)||url.length>2000)){msg.textContent="Добавь не более 10 корректных HTTPS-ссылок (каждая до 2000 символов).";return;}const deliveryInstructionUrl=deliveryInstructionUrls[0]||"";const noticeStatus=document.getElementById("pNoticeStatus").value;const noticeText=document.getElementById("pNoticeText").value.trim();if(noticeText.length>500){msg.textContent="Пояснение к статусу не должно превышать 500 символов.";return;}
 btn.disabled=true;msg.textContent="Сохраняю…";
 try{
  const body={action:"save_product",id:document.getElementById("pId").value||undefined,slug:document.getElementById("pSlug").value.trim().toLowerCase(),name:document.getElementById("pName").value.trim(),description:document.getElementById("pDescription").value.trim(),subtitle:document.getElementById("pSubtitle").value.trim(),game_category:document.getElementById("pGame").value,catalog_section:document.getElementById("pSection").dataset.value||"",subcategory:document.getElementById("pSubcategory").dataset.value||document.getElementById("pSection").dataset.value||"",image_url:document.getElementById("pImage").value.trim(),delivery_instruction_url:deliveryInstructionUrl,delivery_instruction_urls:deliveryInstructionUrls,delivery_instruction_file_path:document.getElementById("pDeliveryInstructionFilePath").value.trim(),features:document.getElementById("pFeatures").value.split(";").map(x=>x.trim()).filter(Boolean),platform:document.getElementById("pPlatform").value,sort_order:Number(document.getElementById("pSort").value)||0,is_active:document.getElementById("pActive").checked,notice_status:noticeStatus,notice_text:noticeText,plans};
  await api("POST",body);msg.textContent="Сохранено";document.getElementById("productEditor").classList.add("hide");await loadProducts();
 }catch(e){msg.textContent="Ошибка: "+e.message;}finally{btn.disabled=false;}
};
document.getElementById("uploadCertificateInstructionFile").onclick=async()=>{
 const productId=document.getElementById("pId").value,file=document.getElementById("pDeliveryInstructionFile").files[0],msg=document.getElementById("pCertificateInstructionFileMsg"),btn=document.getElementById("uploadCertificateInstructionFile");
 if(!productId){msg.textContent="Сначала сохрани общий товар iOS Certificate.";return;}
 if(!file){msg.textContent="Выбери PDF или TXT файл.";return;}
 const ext=(file.name.split(".").pop()||"").toLowerCase();
 if(!["pdf","txt"].includes(ext)||file.size<1||file.size>8*1024*1024){msg.textContent="Допускается PDF или TXT размером до 8 МБ.";return;}
 btn.disabled=true;msg.textContent="Загружаю файл через защищённый сервер…";
 try{
  const url="/api/web/admin?api=1&action=upload_certificate_instruction_file&product_id="+encodeURIComponent(productId)+"&file_name="+encodeURIComponent(file.name)+"&file_size="+file.size;
  const response=await fetch(url,{method:"POST",headers:adminAuthHeaders({"Content-Type":file.type||"application/octet-stream"}),body:file});
  const data=await response.json().catch(()=>({}));
  if(!response.ok)throw new Error(data.error||data.message||"Не удалось загрузить файл.");
  document.getElementById("pDeliveryInstructionFilePath").value=data.storage_path||"";
  document.getElementById("pCertificateInstructionFileCurrent").textContent="Прикреплён: "+(data.file_name||file.name);
  msg.textContent="Файл сохранён. Он будет добавлен к новым заказам общего iOS-сертификата.";
  document.getElementById("pDeliveryInstructionFile").value="";
  await loadProducts();
 }catch(error){msg.textContent="Ошибка: "+error.message;}
 finally{btn.disabled=false;}
};
function openQuickProductSettings(p){
 if(!p)return;
 const plans=p.kds_product_plans||p.plans||[];
 const backdrop=document.createElement("div");backdrop.className="modal-backdrop";backdrop.id="kdsQuickProductModal";
 backdrop.innerHTML='<div class="modal-card"><div class="top"><div><div class="number">Быстрые настройки</div><div class="muted">'+esc(p.name)+'</div></div><button type="button" data-quick-close>Закрыть</button></div><div class="kds-quick-product-grid"><div class="field"><label>Видимость товара</label><label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="kqActive" '+(p.is_active!==false?'checked':'')+'> Показывать в магазине</label></div><div class="field"><label>Статус карточки</label><select id="kqStatus"><option value="">Без статуса</option><option value="Ожидает обновления">Ожидает обновления</option><option value="Технические работы">Технические работы</option></select></div></div><div class="field"><label>Пояснение к статусу (необязательно)</label><input id="kqStatusText" maxlength="500" placeholder="Например: обновление поставщика"></div><div class="number" style="margin:14px 0 4px">Скидки по тарифам</div><div class="muted">Оставь поле пустым, чтобы убрать скидку. Цена должна быть ниже обычной.</div><div id="kqPlans"></div><div class="muted" id="kqMessage" style="margin-top:9px"></div><div class="kds-quick-modal-actions"><button type="button" data-quick-close>Отмена</button><button type="button" class="primary" id="kqSave">Сохранить изменения</button></div></div>';
 document.body.appendChild(backdrop);
 const status=backdrop.querySelector('#kqStatus');status.value=p.notice_status||'';
 backdrop.querySelector('#kqStatusText').value=p.notice_text||'';
 const plansHost=backdrop.querySelector('#kqPlans');
 plansHost.innerHTML=plans.map((x,i)=>'<div class="kds-quick-plan"><div><b>'+esc(x.duration_label||x.name||('Тариф '+(i+1)))+'</b><small>Обычная цена: '+money(x.price_rub??x.price??0)+'</small></div><input type="text" inputmode="decimal" data-kq-discount="'+i+'" value="'+(x.discount_price_rub??'')+'" placeholder="Скидка ₽"></div>').join('')||'<div class="empty">У товара пока нет тарифов.</div>';
 const close=()=>backdrop.remove();backdrop.querySelectorAll('[data-quick-close]').forEach(b=>b.addEventListener('click',close));backdrop.addEventListener('click',e=>{if(e.target===backdrop)close();});
 backdrop.querySelector('#kqSave').onclick=async()=>{
  const msg=backdrop.querySelector('#kqMessage'),btn=backdrop.querySelector('#kqSave');
  const discountInputs=[...backdrop.querySelectorAll('[data-kq-discount]')];
  const nextPlans=plans.map((x,i)=>{const raw=String(discountInputs[i]?.value??'').trim();return {...x,duration_label:x.duration_label||x.name||('Тариф '+(i+1)),duration_days:Number(x.duration_days),price_rub:Number(x.price_rub??x.price),purchase_price_rub:Number(x.purchase_price_rub??x.cost_rub??0),discount_price_rub:raw===''?null:parseRubInput(raw),is_active:x.is_active!==false};});
  for(let i=0;i<nextPlans.length;i++){const x=nextPlans[i];if(!Number.isSafeInteger(x.duration_days)||x.duration_days<1||!validRubAmount(x.price_rub)||!validRubAmount(x.purchase_price_rub,true)||(x.discount_price_rub!==null&&(!validRubAmount(x.discount_price_rub)||x.discount_price_rub>=x.price_rub))){msg.textContent='Проверь скидку и данные тарифа №'+(i+1)+'. Скидка должна быть ниже обычной цены.';return;}}
  const noticeText=backdrop.querySelector('#kqStatusText').value.trim();if(noticeText.length>500){msg.textContent='Пояснение слишком длинное.';return;}
  btn.disabled=true;msg.textContent='Сохраняю…';
  try{
   await api('POST',{action:'save_product',id:p.id,slug:p.slug,name:p.name,description:p.description||'',subtitle:p.subtitle||'Mod Menu',game_category:p.game_category,catalog_section:p.catalog_section||p.subcategory||'Донат',subcategory:p.subcategory||p.catalog_section||'Донат',image_url:p.image_url||'',delivery_instruction_url:p.delivery_instruction_url||'',delivery_instruction_urls:normalizeProductInstructionUrls(p),delivery_instruction_file_path:p.delivery_instruction_file_path||'',features:Array.isArray(p.features)?p.features:[],platform:p.platform||'Android',sort_order:Number(p.sort_order)||0,is_active:backdrop.querySelector('#kqActive').checked,notice_status:status.value,notice_text:noticeText,plans:nextPlans});
   close();await loadProducts();
  }catch(err){msg.textContent='Ошибка: '+err.message;btn.disabled=false;}
 };
}
document.getElementById("productsList").onclick=async e=>{
 const edit=e.target.closest("[data-edit]"),quick=e.target.closest("[data-quick-product]"),toggle=e.target.closest("[data-toggle]"),stock=e.target.closest("[data-stock]");
 if(stock){await showInventoryForProduct(stock.dataset.stock);return;}
 if(quick){const p=allProducts.find(x=>String(x.id)===quick.dataset.quickProduct);openQuickProductSettings(p);return;}
 if(edit){const p=allProducts.find(x=>String(x.id)===edit.dataset.edit);openEditor(p);return;}
 if(toggle){toggle.disabled=true;try{await api("POST",{action:"toggle_product",product_id:toggle.dataset.toggle,is_active:toggle.dataset.active!=="true"});await loadProducts();}catch(err){alert(err.message);toggle.disabled=false;}}
};
document.getElementById("newProduct").onclick=()=>openEditor();
document.getElementById("cancelProduct").onclick=()=>document.getElementById("productEditor").classList.add("hide");
document.getElementById("reloadProducts").onclick=loadProducts;
let inventoryProducts=[];
async function loadInventory(){
 const d=await api("GET",null,"products");inventoryProducts=d.products||[];
 setDropdown("inventoryProduct",inventoryProducts.map(p=>({value:p.id,label:p.name})),"");
 renderInventoryPlans();
 document.getElementById("inventoryProductsList").innerHTML=inventoryProducts.map(p=>{const plans=p.kds_product_plans||p.plans||[];return '<article class="product"><b>'+esc(p.name)+'</b>'+plans.map(x=>{const inv=x.kds_key_inventory||[];const available=inv.filter(k=>k.status==="available").length;const used=inv.filter(k=>k.status!=="available").length;return '<div class="planline">'+esc(x.duration_label)+' · В наличии: <b>'+available+'</b> · Использовано: '+used+'</div>';}).join("")+'</article>';}).join("");
}
function renderInventoryPlans(){const pid=document.getElementById("inventoryProduct").dataset.value||"";const p=inventoryProducts.find(x=>String(x.id)===String(pid));const plans=p?.kds_product_plans||p?.plans||[];setDropdown("inventoryPlan",plans.map(x=>({value:x.id,label:x.duration_label+" · "+x.duration_days+" дн."})),"");}
document.getElementById("saveInventory").onclick=async()=>{const msg=document.getElementById("inventoryMsg"),plan_id=document.getElementById("inventoryPlan").dataset.value||"",keys=document.getElementById("inventoryLines").value.split(";").map(x=>x.trim()).filter(Boolean);if(!plan_id){msg.textContent="Выбери тариф";return;}if(!keys.length){msg.textContent="Добавь хотя бы одну строку";return;}if(keys.length>500){msg.textContent="За один раз можно добавить максимум 500 строк";return;}const btn=document.getElementById("saveInventory");btn.disabled=true;msg.textContent="Сохраняю…";try{const d=await api("POST",{action:"add_keys",plan_id,keys});msg.textContent="Добавлено: "+d.added+" из "+d.submitted;document.getElementById("inventoryLines").value="";await loadInventory();}catch(e){msg.textContent="Ошибка: "+e.message;}finally{btn.disabled=false;}};
document.getElementById("clearInventory").onclick=()=>{document.getElementById("inventoryLines").value="";document.getElementById("inventoryMsg").textContent="";};
document.getElementById("inventoryProductsList").onclick=e=>{const b=e.target.closest("[data-stock]");if(!b)return;setDropdown("inventoryProduct",inventoryProducts.map(p=>({value:p.id,label:p.name})),b.dataset.stock);renderInventoryPlans();document.getElementById("inventoryLines").focus();};
async function showInventoryForProduct(productId){showAdminSection("inventorySection");try{await loadInventory();setDropdown("inventoryProduct",inventoryProducts.map(p=>({value:p.id,label:p.name})),productId);renderInventoryPlans();document.getElementById("inventoryLines").focus();}catch(e){document.getElementById("inventoryMsg").textContent="Ошибка загрузки: "+e.message;}}

let KDSbotState={plans:[],products:[],mappings:[]}; 
function KDSbotPlanLabel(p){
 const prod=Array.isArray(p.kds_products)?p.kds_products[0]:p.kds_products;
 return {title:(prod?.slug==="ios-certificates"?"Общий iOS сертификат":[prod?.game_category,prod?.name].filter(Boolean).join(" · "))+" · "+(p.duration_label||"Тариф"),meta:(p.price_rub??"—")+" ₽ · ID "+p.id};
}
function KDSbotProductLabel(p){
 const id=p.product_id??p.id,name=[p.category?.name,p.position?.name,p.name].filter(Boolean).join(" / ")||"Товар";
 return {id,title:name,meta:"#"+id+" · $"+(p.price_usd??"—")+" · Остаток: "+(p.stock??"—")};
}
function setupKDSbotPicker(kind,items,labelFn){
 const picker=document.getElementById("KDSbot"+kind+"Picker"),search=document.getElementById("KDSbot"+kind+"Search"),hidden=document.getElementById("KDSbot"+kind),list=document.getElementById("KDSbot"+kind+"Options"),selected=document.getElementById("KDSbot"+kind+"Selected");
 const render=()=>{
  const q=search.value.trim().toLocaleLowerCase("ru");
  const matches=items.map(item=>({item,label:labelFn(item)})).filter(x=>(x.label.title+" "+x.label.meta).toLocaleLowerCase("ru").includes(q)).slice(0,100);
  list.innerHTML=matches.length?matches.map(x=>'<button type="button" class="supplier-picker-option" data-value="'+esc(kind==="Plan"?x.item.id:x.label.id)+'">'+esc(x.label.title)+'<small>'+esc(x.label.meta)+'</small></button>').join(""):'<div class="supplier-picker-empty">Ничего не найдено. Измени запрос.</div>';
  picker.classList.add("open");
 };
 search.onfocus=render;search.oninput=()=>{hidden.value="";selected.textContent=kind==="Plan"?"Тариф не выбран":"Товар не выбран";render();};
 list.onclick=e=>{const b=e.target.closest("[data-value]");if(!b)return;hidden.value=b.dataset.value;const found=items.find(x=>String(kind==="Plan"?x.id:(x.product_id??x.id))===String(hidden.value));const label=labelFn(found);search.value=label.title;selected.textContent="Выбрано: "+label.title+" · "+label.meta;picker.classList.remove("open");};
 if(!window.__KDSbotPickerOutside){window.__KDSbotPickerOutside=true;document.addEventListener("click",e=>document.querySelectorAll(".supplier-picker.open").forEach(p=>{if(!p.contains(e.target))p.classList.remove("open");}));}
}
function renderKDSbotPickers(){
 setupKDSbotPicker("Plan",KDSbotState.plans,KDSbotPlanLabel);
 setupKDSbotPicker("Product",KDSbotState.products,KDSbotProductLabel);
 document.getElementById("KDSbotPlanSearch").value="";
 document.getElementById("KDSbotProductSearch").value="";
 document.getElementById("KDSbotPlan").value="";
 document.getElementById("KDSbotProduct").value="";
 document.getElementById("KDSbotPlanSelected").textContent="Тариф не выбран";
 document.getElementById("KDSbotProductSelected").textContent="Товар не выбран";
}

async function loadKDSbot(){
 const status=document.getElementById("KDSbotStatus"),account=document.getElementById("KDSbotAccount"),msg=document.getElementById("KDSbotMsg");
 status.textContent="Подключаюсь к KDSbot…";msg.textContent="";
 try{
  const d=await api("GET",null,"KDSbot");
  const allowedPlan=p=>{const prod=Array.isArray(p.kds_products)?p.kds_products[0]:p.kds_products;return (prod?.game_category==="PUBG Mobile"&&prod?.subcategory==="Ключи")||(prod?.slug==="ios-certificates"&&prod?.platform==="iOS");};KDSbotState={plans:(d.plans||[]).filter(allowedPlan),products:d.supplier_products||[],mappings:(d.mappings||[]).filter(m=>(d.plans||[]).some(p=>p.id===m.plan_id&&allowedPlan(p)))};
  const bal=d.account?.balance_usd??"—",login=d.account?.login??"—";
  account.classList.remove("hide");
  account.innerHTML='<b>Аккаунт поставщика: '+esc(login)+'</b><p>Баланс: <strong>'+esc(bal)+' USD</strong></p><p>Товаров в каталоге: '+KDSbotState.products.length+'</p>';
  status.textContent="Подключение успешно. Каталог и баланс получены.";
  renderKDSbotPickers();
  renderKDSbotMappings();
 }catch(e){status.textContent="Ошибка подключения: "+e.message;account.classList.add("hide");document.getElementById("KDSbotMappings").innerHTML='<div class="notice error">'+esc(e.message)+'</div>';}
}
function renderKDSbotMappings(){
 const el=document.getElementById("KDSbotMappings"),plans=KDSbotState.plans,products=KDSbotState.products;
 if(!KDSbotState.mappings.length){el.innerHTML='<div class="empty">Привязок пока нет. Автозакупка не включена ни для одного тарифа.</div>';return;}
 el.innerHTML=KDSbotState.mappings.map(m=>{
  const plan=plans.find(p=>p.id===m.plan_id),prod=Array.isArray(plan?.kds_products)?plan.kds_products[0]:plan?.kds_products;
  const supplier=products.find(p=>Number(p.product_id??p.id)===Number(m.supplier_product_id));
  return '<article class="market-admin-card"><h3>'+esc(prod?.name||"Тариф")+' · '+esc(plan?.duration_label||"")+'</h3><p>Поставщик: #'+esc(m.supplier_product_id)+' · '+esc(m.supplier_product_name||supplier?.name||supplier?.position?.name||"Товар")+'</p><div class="market-admin-actions"><button class="warn" data-KDSbot-delete="'+esc(m.plan_id)+'">Удалить привязку</button></div></article>';
 }).join("");
}
document.getElementById("KDSbotReload").onclick=loadKDSbot;
document.getElementById("KDSbotSave").onclick=async()=>{
 const plan_id=document.getElementById("KDSbotPlan").value,supplier_product_id=Number(document.getElementById("KDSbotProduct").value),msg=document.getElementById("KDSbotMsg"),btn=document.getElementById("KDSbotSave");
 if(!plan_id||!Number.isSafeInteger(supplier_product_id)||supplier_product_id<=0){msg.textContent="Выбери тариф магазина и товар поставщика.";return;}
 btn.disabled=true;msg.textContent="Проверяю товар у поставщика и сохраняю…";
 try{await api("POST",{action:"save_KDSbot_mapping",plan_id,supplier_product_id});msg.textContent="Привязка сохранена. Автозакупка включена для этого тарифа.";await loadKDSbot();}
 catch(e){msg.textContent="Ошибка: "+e.message;}
 finally{btn.disabled=false;}
};
document.getElementById("KDSbotMappings").addEventListener("click",async e=>{
 const b=e.target.closest("[data-KDSbot-delete]");if(!b)return;
 if(!confirm("Удалить привязку? Новые заказы по этому тарифу больше не будут покупать товар у KDSbot."))return;
 b.disabled=true;try{await api("POST",{action:"delete_KDSbot_mapping",plan_id:b.dataset.KDSbotDelete});await loadKDSbot();}catch(e){alert(e.message);b.disabled=false;}
});

let KDSoxideState={plans:[],products:[],mappings:[]};
function boPlanLabel(p){const prod=Array.isArray(p.kds_products)?p.kds_products[0]:p.kds_products;return {title:[prod?.game_category,prod?.name,p.duration_label].filter(Boolean).join(" · ")||"Тариф",meta:(p.price_rub??"—")+" ₽ · ID "+p.id};}
function boProductLabel(p){const id=p.product_id??p.id;const name=[p.category?.name,p.position?.name,p.name].filter(Boolean).join(" / ")||"Товар";return {id,title:name,meta:"#"+id+" · $"+(p.price_usd??"—")+" · Остаток: "+(p.stock??"—")};}
function setupBOPicker(kind,items,labelFn){
 const picker=document.getElementById("KDSoxide"+kind+"Picker"),search=document.getElementById("KDSoxide"+kind+"Search"),hidden=document.getElementById("KDSoxide"+kind),list=document.getElementById("KDSoxide"+kind+"Options"),selected=document.getElementById("KDSoxide"+kind+"Selected");
 const render=()=>{const q=search.value.trim().toLocaleLowerCase("ru");const matches=items.map(item=>({item,label:labelFn(item)})).filter(x=>(x.label.title+" "+x.label.meta).toLocaleLowerCase("ru").includes(q)).slice(0,100);list.innerHTML=matches.length?matches.map(x=>'<button type="button" class="supplier-picker-option" data-value="'+esc(kind==="Plan"?x.item.id:x.label.id)+'">'+esc(x.label.title)+'<small>'+esc(x.label.meta)+'</small></button>').join(""):'<div class="supplier-picker-empty">Ничего не найдено.</div>';picker.classList.add("open");};
 search.onfocus=render;search.oninput=()=>{hidden.value="";selected.textContent=kind==="Plan"?"Тариф не выбран":"Товар не выбран";render();};
 list.onclick=e=>{const b=e.target.closest("[data-value]");if(!b)return;hidden.value=b.dataset.value;const found=items.find(x=>String(kind==="Plan"?x.id:(x.product_id??x.id))===String(hidden.value));const label=labelFn(found);search.value=label.title;selected.textContent="Выбрано: "+label.title+" · "+label.meta;picker.classList.remove("open");};
}
function renderKDSoxidePickers(){setupBOPicker("Plan",KDSoxideState.plans,boPlanLabel);setupBOPicker("Product",KDSoxideState.products,boProductLabel);}
function renderKDSoxideMappings(){
 const el=document.getElementById("KDSoxideMappings"),plans=KDSoxideState.plans,products=KDSoxideState.products;
 if(!KDSoxideState.mappings.length){el.innerHTML='<div class="notice">Привязок пока нет.</div>';return;}
 el.innerHTML=KDSoxideState.mappings.map(m=>{const plan=plans.find(p=>p.id===m.plan_id),prod=products.find(p=>String(p.product_id??p.id)===String(m.supplier_product_id));return '<article class="market-admin-card"><h3>'+esc((plan?.kds_products?.name)||plan?.name||("Тариф "+m.plan_id))+'</h3><p>Товар поставщика: '+esc(prod?.name||prod?.position?.name||("#"+m.supplier_product_id))+'</p><div class="market-admin-actions"><button class="warn" data-KDSoxide-delete="'+esc(m.plan_id)+'">Удалить привязку</button></div></article>';}).join("");
}
async function loadKDSoxide(){
 const status=document.getElementById("KDSoxideStatus"),account=document.getElementById("KDSoxideAccount"),msg=document.getElementById("KDSoxideMsg");status.textContent="Подключаюсь к KDSoxide…";msg.textContent="";
 try{
  const d=await api("GET",null,"KDSoxide");
  KDSoxideState={plans:d.plans||[],products:d.supplier_products||d.products||[],mappings:d.mappings||[]};
  const bal=d.account?.balance_usd??"—",login=d.account?.login??"—";account.classList.remove("hide");
  account.innerHTML='<b>Аккаунт поставщика: '+esc(login)+'</b><p>Баланс: <strong>'+esc(bal)+' USD</strong></p><p>Товаров в каталоге: '+KDSoxideState.products.length+'</p>';
  status.textContent="Подключение успешно. Каталог и баланс получены.";renderKDSoxidePickers();renderKDSoxideMappings();
 }catch(e){status.textContent="Ошибка подключения: "+e.message;account.classList.add("hide");document.getElementById("KDSoxideMappings").innerHTML='<div class="notice error">'+esc(e.message)+'</div>';}
}
document.getElementById("KDSoxideReload").onclick=loadKDSoxide;
document.getElementById("KDSoxideSave").onclick=async()=>{const plan_id=document.getElementById("KDSoxidePlan").value,supplier_product_id=Number(document.getElementById("KDSoxideProduct").value),msg=document.getElementById("KDSoxideMsg"),btn=document.getElementById("KDSoxideSave");if(!plan_id||!Number.isSafeInteger(supplier_product_id)||supplier_product_id<=0){msg.textContent="Выбери тариф и товар поставщика.";return;}btn.disabled=true;msg.textContent="Проверяю товар и сохраняю привязку…";try{await api("POST",{action:"save_KDSoxide_mapping",plan_id,supplier_product_id});msg.textContent="Привязка сохранена.";await loadKDSoxide();}catch(e){msg.textContent="Ошибка: "+e.message;}finally{btn.disabled=false;}};
document.getElementById("KDSoxideMappings").addEventListener("click",async e=>{const b=e.target.closest("[data-KDSoxide-delete]");if(!b)return;if(!confirm("Удалить привязку KDSoxide?"))return;b.disabled=true;try{await api("POST",{action:"delete_KDSoxide_mapping",plan_id:b.dataset.KDSoxideDelete});await loadKDSoxide();}catch(e){alert(e.message);b.disabled=false;}});
function showAdminSection(which){const sections=["ordersSection","productsSection","inventorySection","announcementsSection","gamesSection","analyticsSection","auditSection","marketplaceSection","supportSection","amlSection","withdrawalsSection","sanctionsSection","supplierSection","KDSoxideSection","mediaPartnersSection"];const tabs=["ordersTab","productsTab","inventoryTab","announcementsTab","gamesTab","analyticsTab","auditTab","marketplaceTab","supportTab","amlTab","withdrawalsTab","sanctionsTab","supplierTab","KDSoxideTab","mediaPartnersTab"];for(const id of sections){const el=document.getElementById(id);if(el)el.classList.toggle("hide",id!==which);}for(const id of tabs){const el=document.getElementById(id);if(el)el.classList.toggle("primary",id===(which+"Tab").replace("Section",""));}if(which==="productsSection")loadProducts();if(which==="inventorySection")loadInventory();if(which==="announcementsSection"){loadAnnouncements();loadBroadcastHistory();}if(which==="gamesSection")loadGames();if(which==="analyticsSection")loadAnalytics();if(which==="auditSection")loadAudit();if(which==="marketplaceSection")loadMarketplaceAdmin();if(which==="supportSection")loadSupportAdmin();if(which==="amlSection")loadAmlAdmin();if(which==="withdrawalsSection")loadAdminWithdrawals();if(which==="supplierSection")loadKDSbot();if(which==="KDSoxideSection")loadKDSoxide();if(which==="mediaPartnersSection")loadMediaAdmin();}

let mediaAdminRows=[],mediaAdminChecks=[],mediaAdminEditing=null;
function mediaAdminMoney(v){return Number(v||0).toLocaleString('ru-RU',{maximumFractionDigits:2})+' ₽';}
function mediaAdminStatus(s){return ({active:'Активен',paused:'Приостановлен',review:'На проверке',disabled:'Отключён',deleted:'Удалён'})[s]||s||'—';}
function renderMediaAdmin(data){const stats=data.stats||data.summary||{},partners=data.partners||[];mediaAdminRows=partners;mediaAdminChecks=data.pending_checks||[];
 const stat=(label,val)=>'<div class="stat"><small>'+esc(label)+'</small><strong>'+esc(val)+'</strong></div>';
 document.getElementById('mediaAdminStats').innerHTML=[stat('Партнёры',stats.partners_count??partners.length),stat('Начислено партнёрам',mediaAdminMoney(stats.accrued??stats.media_accrued??stats.total_accrued)),stat('Заморожено · 48 ч.',mediaAdminMoney(stats.held??stats.media_held??stats.hold_48h))].join('');
 renderMediaAdminRows();renderMediaAdminChecks();}
function renderMediaAdminRows(){const q=(document.getElementById('mediaAdminSearch').value||'').trim().toLowerCase(),status=document.getElementById('mediaAdminFilter').value,tierFilter=document.getElementById('mediaAdminTierFilter').value;
 const rows=mediaAdminRows.filter(p=>{const st=String(p.status||'pending').toLowerCase(),tier=String(p.tier||'').toUpperCase();const u=p.user||{},uid=p.user_id||p.partner_user_id||u.id||p.id;return (status==='all'||st===status)&&(tierFilter==='all'||tier===tierFilter)&&(!q||[adminKadziNicknames[uid],p.seller_nickname,formatAdminKadziId(uid),p.kadzi_id,p.username,u.username,p.telegram_user_id,u.telegram_user_id,p.first_name,u.first_name,p.media_url,p.verified_subscribers,p.verified_views_30d].some(x=>String(x||'').toLowerCase().includes(q)));});
 const out=document.getElementById('mediaAdminPartners');out.innerHTML=rows.length?rows.map(p=>{const uid=p.user_id||p.partner_user_id||p.user?.id||p.id,subscribers=Number(p.verified_subscribers||0),views=Number(p.verified_views_30d??p.views_30d??p.verified_views??0),tier=p.tier||'—',first=p.first_name||p.user?.first_name||'',tg=p.telegram_user_id||p.user?.telegram_user_id||'—',account=p.media_url||p.media_account_url||p.account_url||'',status=p.status||'pending';const title=esc(adminKadziNicknames[uid]||p.seller_nickname||first||'Пользователь'),username=p.username||p.user?.username||'',kadziId=formatAdminKadziId(uid),verifiedAt=p.subscribers_verified_at?new Date(p.subscribers_verified_at).toLocaleString('ru-RU',{timeZone:"Europe/Moscow",hourCycle:"h23"}):'не проверено';return '<article class="market-admin-card" style="margin:9px 0"><label style="display:flex;align-items:center;gap:7px;margin-bottom:8px"><input type="checkbox" data-media-select="'+esc(uid)+'"> Выбрать партнёра</label><div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap"><div><b>'+title+'</b><div class="muted">KADZI ID: '+esc(kadziId)+' · Telegram: '+esc(username?'@'+username:'—')+'</div><div class="muted">Telegram ID: '+esc(tg)+' · '+esc(account||'Ссылка не указана')+'</div><div class="muted">Уровень: '+esc(tier)+' · '+Number(p.commission_percent||0)+'% · Статус: '+esc(mediaAdminStatus(status))+'</div><div class="muted">Подписчики: <b>'+subscribers.toLocaleString('ru-RU')+'</b> · Проверено: '+esc(verifiedAt)+'</div><div class="muted">Просмотры за 30 дней: '+views.toLocaleString('ru-RU')+' · необязательная статистика</div><div class="muted">Начислено: '+mediaAdminMoney(p.accrued)+' · Заморожено: '+mediaAdminMoney(p.held)+' · Разблокировано: '+mediaAdminMoney(p.available)+'</div><div class="muted">Привлечено: '+esc(p.invited??0)+' · Продавцов: '+esc(p.invited_sellers??0)+'</div></div></div><div class="actions" style="margin-top:9px"><button data-media-status="active" data-media-id="'+esc(uid)+'">Активировать</button><button data-media-status="paused" data-media-id="'+esc(uid)+'">Приостановить</button><button data-media-status="review" data-media-id="'+esc(uid)+'">На проверку</button><button data-media-status="disabled" data-media-id="'+esc(uid)+'">Отключить</button><button data-media-verify="'+esc(uid)+'">Проверить подписчиков</button><button data-media-tier-change="'+esc(uid)+'" data-media-tier="'+(tier==='START'?'PRO':'VIP')+'" '+(tier==='VIP'?'disabled':'')+'>Повысить уровень</button><button data-media-tier-change="'+esc(uid)+'" data-media-tier="'+(tier==='VIP'?'PRO':'START')+'" '+(tier==='START'?'disabled':'')+'>Понизить уровень</button><button data-media-edit="'+esc(uid)+'">Изменить параметры</button><button data-media-delete="'+esc(uid)+'" style="border-color:#f43f5e;color:#fb7185">Удалить партнёра</button></div></article>';}).join(''):'<div class="notice">Нет партнёров по выбранным фильтрам.</div>';}
function renderMediaAdminChecks(){const el=document.getElementById('mediaAdminChecks');const checks=mediaAdminChecks;el.innerHTML=checks.length?checks.map(c=>{const u=c.user||{},uid=c.partner_user_id||u.id,platformNick=adminKadziNicknames[uid]||c.seller_nickname||u.first_name||'Пользователь',kadziId=c.kadzi_id||formatAdminKadziId(uid);return '<article class="market-admin-card" style="margin:8px 0"><b>'+esc(platformNick)+'</b><div class="muted">KADZI ID: '+esc(kadziId)+' · Telegram: '+esc(u.username?'@'+u.username:'—')+' · Telegram ID: '+esc(u.telegram_user_id||'—')+'</div><div class="muted">Заявлено просмотров (необязательно): '+Number(c.views_30d||0).toLocaleString('ru-RU')+' · '+esc(c.media_url||'Ссылка отсутствует')+'</div><div class="actions"><button class="primary" data-media-check-approve="'+esc(c.id)+'" data-media-check-user="'+esc(c.partner_user_id)+'" data-media-check-views="'+esc(c.views_30d)+'" data-media-check-url="'+esc(c.media_url||'')+'" data-media-check-proof="'+esc(c.proof_url||'')+'">Подтвердить</button><button data-media-check-reject="'+esc(c.id)+'">Отклонить</button></div></article>';}).join(''):'<div class="notice">Нет заявок на проверку.</div>';}
async function loadMediaAdmin(){const out=document.getElementById('mediaAdminPartners');out.innerHTML='<div class="notice">Загрузка партнёров и проверок…</div>';try{const data=await marketAdminApi('GET',null,'media_admin_overview');await loadAdminKadziNicknames([...(data.partners||[]).map(p=>p.user_id||p.partner_user_id||p.user?.id||p.id),...(data.pending_checks||[]).map(c=>c.partner_user_id||c.user?.id)]);renderMediaAdmin(data);}catch(e){out.innerHTML='<div class="notice error">Ошибка загрузки: '+esc(e.message)+'</div>';}}
function mediaAdminResetForm(){mediaAdminEditing=null;document.getElementById('mediaAdminEditId').value='';document.getElementById('mediaAdminUser').value='';document.getElementById('mediaAdminTier').value='START';document.getElementById('mediaAdminSubscribers').value='';document.getElementById('mediaAdminViews').value='';document.getElementById('mediaAdminAccount').value='';document.getElementById('mediaAdminNote').value='';document.getElementById('mediaAdminFormTitle').textContent='Добавить партнёра';document.getElementById('mediaAdminAdd').textContent='Добавить партнёра';document.getElementById('mediaAdminCancelEdit').classList.add('hide');}
document.getElementById('mediaAdminLookup').onclick=async()=>{const input=document.getElementById('mediaAdminLookupId'),query=input.value.trim(),box=document.getElementById('mediaAdminLookupResult');if(!query){box.innerHTML='<div class=notice>Введите ник KADZI, KADZI ID, Telegram ID или @username.</div>';return;}box.textContent='Поиск пользователя…';try{const d=await marketAdminApi('POST',{action:'media_admin_lookup',query},'media_admin_overview');if(!d||!d.user){box.innerHTML='<div class=notice>Сервер не вернул данные пользователя. Попробуйте повторить поиск.</div>';return;}const u=d.user||{},p=d.partner||{},st=d.stats||{},inv=d.invited_users||[],orders=d.orders||[];await loadAdminKadziNicknames([u.id,...inv.map(x=>x.user_id||x.id)]);box.innerHTML=`<div class=market-admin-card><b>${esc(adminKadziNicknames[u.id]||u.first_name||'Пользователь')}</b><p>KADZI ID: ${esc(u.kadzi_id||formatAdminKadziId(u.id))} · Telegram: ${esc(u.username?'@'+u.username:'—')} · Telegram ID: ${esc(u.telegram_user_id||'—')}</p><p>Дата регистрации: ${esc(u.created_at||'Данные отсутствуют')}</p><p>Медиапартнёр: ${p.user_id?'Да':'Нет'} · Уровень: ${esc(p.tier||'—')} · Статус: ${esc(p.status||'—')} · Вознаграждение: ${esc(p.commission_percent??0)}% от суммы сделки</p><p>Подписчики: ${esc(p.verified_subscribers??0)} · Подтверждено: ${esc(p.subscribers_verified_at||'не проверено')} · Просмотры (необязательно): ${esc(p.verified_views_30d??0)}</p><p>Медиа: ${esc(p.media_url||'—')} · Подтверждение: ${esc(p.proof_url||'—')}</p><p>Заработано: ${mediaAdminMoney(st.accrued)} · Заморожено: ${mediaAdminMoney(st.held)} · Разблокировано: ${mediaAdminMoney(st.available)}</p><p>Привлечено: ${esc(st.invited??0)} · Покупатели: ${esc(st.buyers??0)} · Продавцы: ${esc(st.sellers??0)} · Конверсия: ${st.invited?Math.round(Number(st.buyers||0)/Number(st.invited||0)*100):0}%</p><p>Покупки привлечённых: ${esc(st.confirmed_referral_orders??0)} · Потрачено: ${mediaAdminMoney(st.confirmed_referral_spent)}</p><b>Привлечённые пользователи</b><div>${inv.length?inv.map(x=>`<div class=muted style=padding:7px;border-bottom:1px solid #333>${esc(adminKadziNicknames[x.user_id||x.id]||x.first_name||'Пользователь')} · KDS ${esc(formatAdminKadziId(x.user_id||x.id))} · @${esc(x.username||'—')} · TG ${esc(x.telegram_user_id||'—')} · ${x.is_buyer?'Покупатель':'Нет покупок'} · Покупок ${esc(x.orders_count||0)} · Потрачено ${mediaAdminMoney(x.total_spent_rub||0)}</div>`).join(''):'<div class=muted>Нет данных о привлечённых пользователях.</div>'}</div><b>Заказы пользователя</b><div>${orders.length?orders.map(o=>`<div class=muted>${esc(o.order_code||o.id)} · ${esc(o.status||'—')} · ${mediaAdminMoney(o.total_rub)} · ${esc(o.created_at||'')}</div>`).join(''):'<div class=muted>Нет заказов пользователя.</div>'}</div></div>`;}catch(e){const msg=String(e?.message||e||'Ошибка');box.innerHTML='<div class=notice error>'+esc(/404|NOT_FOUND|не найден/i.test(msg)?'Пользователь не найден в базе KADZI STORE.':('Ошибка поиска: '+msg))+'</div>';}};document.getElementById('mediaAdminLookupId').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();document.getElementById('mediaAdminLookup').click();}});document.getElementById('mediaAdminReload').onclick=loadMediaAdmin;document.getElementById('mediaAdminSearch').addEventListener('input',renderMediaAdminRows);document.getElementById('mediaAdminFilter').onchange=renderMediaAdminRows;document.getElementById('mediaAdminTierFilter').onchange=renderMediaAdminRows;document.getElementById('mediaAdminCancelEdit').onclick=mediaAdminResetForm;
document.getElementById('mediaAdminAdd').onclick=async()=>{const msg=document.getElementById('mediaAdminMsg'),input=document.getElementById('mediaAdminUser').value.trim(),tier=document.getElementById('mediaAdminTier').value,verified_subscribers=Math.max(0,Math.floor(Number(document.getElementById('mediaAdminSubscribers').value||0))),views=Math.max(0,Math.floor(Number(document.getElementById('mediaAdminViews').value||0))),media_url=document.getElementById('mediaAdminAccount').value.trim(),note=document.getElementById('mediaAdminNote').value.trim(),editId=document.getElementById('mediaAdminEditId').value.trim();if(!input&&!editId){msg.textContent='Укажи ник KADZI, KADZI ID, Telegram ID или @username.';return;}msg.textContent='Сохраняю…';try{const body=editId?{action:'media_admin_edit',user_id:editId,tier,verified_subscribers,views_30d:views,media_url,note}:{action:'media_admin_add',query:input,tier,verified_subscribers,views_30d:views,media_url,note};await marketAdminApi('POST',body,'media_admin_overview');msg.textContent=editId?'Изменения сохранены.':'Партнёр добавлен.';mediaAdminResetForm();await loadMediaAdmin();}catch(e){msg.textContent='Ошибка: '+e.message;}};
document.getElementById('mediaAdminPartners').addEventListener('click',async e=>{const status=e.target.closest('[data-media-status]'),tierChange=e.target.closest('[data-media-tier-change]'),verify=e.target.closest('[data-media-verify]'),edit=e.target.closest('[data-media-edit]');try{if(status){if(status.dataset.mediaStatus==='disabled'&&!confirm('Полностью отключить медиапартнёра?'))return;await marketAdminApi('POST',{action:'media_admin_set_status',user_id:status.dataset.mediaId,status:status.dataset.mediaStatus},'media_admin_overview');await loadMediaAdmin();}else if(tierChange){const targetTier=tierChange.dataset.mediaTier;if(!confirm('Изменить уровень партнёра на '+targetTier+'?'))return;await marketAdminApi('POST',{action:'media_admin_change_tier',user_id:tierChange.dataset.mediaTierChange,tier:targetTier},'media_admin_overview');await loadMediaAdmin();}else if(verify){const p=mediaAdminRows.find(x=>(x.user_id||x.user?.id||x.id)===verify.dataset.mediaVerify);const raw=prompt('Подтверждённое количество подписчиков:',String(p?.verified_subscribers||0));if(raw===null)return;const subscribers=Number(raw);if(!Number.isSafeInteger(subscribers)||subscribers<0){alert('Введите корректное количество подписчиков.');return;}const suggested=subscribers>=10000?'VIP':subscribers>=1000?'PRO':'START';const tier=prompt('Уровень, который ты назначаешь вручную: START, PRO или VIP.',p?.tier||suggested);if(tier===null)return;if(!['START','PRO','VIP'].includes(tier.trim().toUpperCase())){alert('Допустимые уровни: START, PRO, VIP.');return;}const media_url=prompt('Ссылка на канал/медиа-аккаунт:',p?.media_url||'');if(media_url===null)return;const note=prompt('Заметка (необязательно):',p?.admin_note||'')||'';await marketAdminApi('POST',{action:'media_admin_edit',user_id:verify.dataset.mediaVerify,tier:tier.trim().toUpperCase(),verified_subscribers:subscribers,views_30d:Number(p?.verified_views_30d||0),media_url,note},'media_admin_overview');await loadMediaAdmin();}else if(edit){const p=mediaAdminRows.find(x=>(x.user_id||x.user?.id||x.id)===edit.dataset.mediaEdit);if(!p)throw new Error('Партнёр не найден.');document.getElementById('mediaAdminUser').value=String(p.telegram_user_id||p.user?.telegram_user_id||'');document.getElementById('mediaAdminTier').value=String(p.tier||'START').toUpperCase();document.getElementById('mediaAdminSubscribers').value=String(p.verified_subscribers??0);document.getElementById('mediaAdminViews').value=String(p.verified_views_30d??p.views_30d??0);document.getElementById('mediaAdminAccount').value=p.media_url||p.media_account_url||p.account_url||'';document.getElementById('mediaAdminNote').value=p.admin_note||'';document.getElementById('mediaAdminEditId').value=p.user_id||p.user?.id||p.id;document.getElementById('mediaAdminFormTitle').textContent='Изменить параметры партнёра';document.getElementById('mediaAdminAdd').textContent='Сохранить изменения';document.getElementById('mediaAdminCancelEdit').classList.remove('hide');document.getElementById('mediaAdminFormTitle').scrollIntoView({behavior:'smooth',block:'center'});}else if(e.target.closest('[data-media-delete]')){const del=e.target.closest('[data-media-delete]');if(!confirm('Удалить партнёра из программы и списка? Его профиль партнёра будет скрыт, начисления и история рефералов сохранятся.'))return;const oldText=del.textContent;del.disabled=true;del.textContent='Удаляем…';try{const result=await marketAdminApi('POST',{action:'media_admin_delete_partner',user_id:del.dataset.mediaDelete},'media_admin_overview');if(!result?.success||!result?.removed)throw new Error('Сервер не подтвердил удаление партнёра.');await loadMediaAdmin();alert('Партнёр удалён из списка и программы. История начислений и рефералов сохранена.');}catch(deleteError){del.disabled=false;del.textContent=oldText;throw deleteError;}}}catch(x){alert('Ошибка операции: '+x.message);}});
document.getElementById('mediaAdminChecks').addEventListener('click',async e=>{const approve=e.target.closest('[data-media-check-approve]'),reject=e.target.closest('[data-media-check-reject]');try{if(approve){const note=prompt('Комментарий проверки (необязательно):')||'';await marketAdminApi('POST',{action:'media_admin_verify_views',user_id:approve.dataset.mediaCheckUser,views_30d:Number(approve.dataset.mediaCheckViews),media_url:approve.dataset.mediaCheckUrl,proof_url:approve.dataset.mediaCheckProof,note,check_id:approve.dataset.mediaCheckApprove},'media_admin_overview');await loadMediaAdmin();}else if(reject){const note=prompt('Причина отклонения:')||'';await marketAdminApi('POST',{action:'media_admin_reject_check',check_id:reject.dataset.mediaCheckReject,note},'media_admin_overview');await loadMediaAdmin();}}catch(x){alert('Ошибка проверки: '+x.message);}});

document.getElementById('mediaAdminSelectAll').onchange=e=>document.querySelectorAll('#mediaAdminPartners [data-media-select]').forEach(c=>c.checked=e.target.checked);document.getElementById('mediaAdminBulkApply').onclick=async()=>{const selected=[...document.querySelectorAll('#mediaAdminPartners [data-media-select]:checked')].map(c=>c.dataset.mediaSelect),status=document.getElementById('mediaAdminBulkStatus').value;if(!selected.length||!status){alert('Выбери партнёров и массовое действие.');return;}if(status==='disabled'&&!confirm('Отключить выбранных партнёров?'))return;try{for(const user_id of selected)await marketAdminApi('POST',{action:'media_admin_set_status',user_id,status},'media_admin_overview');document.getElementById('mediaAdminSelectAll').checked=false;document.getElementById('mediaAdminBulkStatus').value='';await loadMediaAdmin();}catch(e){alert('Ошибка массового действия: '+e.message);}};document.getElementById('mediaAdminExport').onclick=()=>{const rows=[['kadzi_nickname','kadzi_id','telegram_username','telegram_user_id','first_name','tier','status','verified_subscribers','subscribers_verified_at','verified_views_30d_optional','media_url','accrued','held','available','invited'],...mediaAdminRows.map(p=>[adminKadziNicknames[p.user_id||p.partner_user_id||p.user?.id||p.id]||p.seller_nickname||'',formatAdminKadziId(p.user_id||p.partner_user_id||p.user?.id||p.id),p.username||p.user?.username||'',p.telegram_user_id,p.first_name,p.tier,p.status,p.verified_subscribers,p.subscribers_verified_at,p.verified_views_30d,p.media_url,p.accrued,p.held,p.available,p.invited])];const csv=rows.map(r=>r.map(v=>'"'+String(v??'').replace(/"/g,'""')+'"').join(',')).join('\n');const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['\ufeff'+csv],{type:'text/csv;charset=utf-8'}));a.download='kadzi_media_partners.csv';a.click();URL.revokeObjectURL(a.href);};

document.getElementById("ordersTab").onclick=()=>showAdminSection("ordersSection");
document.getElementById("productsTab").onclick=()=>showAdminSection("productsSection");
document.getElementById("inventoryTab").onclick=()=>showAdminSection("inventorySection");
document.getElementById("announcementsTab").onclick=()=>showAdminSection("announcementsSection");
document.getElementById("gamesTab").onclick=()=>showAdminSection("gamesSection");document.getElementById("auditTab").onclick=()=>showAdminSection("auditSection");document.getElementById("analyticsTab").onclick=()=>showAdminSection("analyticsSection");document.getElementById("reloadAnalytics").onclick=loadAnalytics;document.getElementById("analyticsRange").onchange=renderAnalytics;
let allGames=[];
async function loadGames(){const el=document.getElementById("gamesList");el.innerHTML='<div class="notice">Загрузка…</div>';try{const d=await api("GET",null,"games");allGames=d.games||[];el.innerHTML=allGames.map(g=>'<article class="product"><div class="product-head"><div><b>'+esc(g.name)+'</b><div class="muted">'+esc(g.slug)+' · Порядок '+esc(g.sort_order)+'</div>'+(g.image_url?'<img src="'+esc(g.image_url)+'" alt="" style="width:100%;max-height:120px;object-fit:cover;border-radius:10px;margin-top:8px">':'')+'</div><span class="status">'+(g.is_active?'Активна':'Скрыта')+'</span></div><div class="actions"><button class="primary" data-game-edit="'+esc(g.id)+'">Изменить</button><button data-game-toggle="'+esc(g.id)+'" data-active="'+(g.is_active?'true':'false')+'">'+(g.is_active?'Скрыть':'Показать')+'</button><button class="warn" data-game-delete="'+esc(g.id)+'">Удалить</button></div></article>').join("")||'<div class="empty">Список игр пуст</div>';}catch(e){el.innerHTML='<div class="notice error">'+esc(e.message)+'</div>';}}
function openGame(g){g=g||{};document.getElementById("gId").value=g.id||"";document.getElementById("gName").value=g.name||"";document.getElementById("gSlug").value=g.slug||"";document.getElementById("gImage").value=g.image_url||"";document.getElementById("gSort").value=g.sort_order??0;document.getElementById("gActive").checked=g.is_active!==false;document.getElementById("gameMsg").textContent="";document.getElementById("gameEditor").classList.remove("hide");}
document.getElementById("newGame").onclick=()=>openGame();document.getElementById("reloadGames").onclick=loadGames;document.getElementById("cancelGame").onclick=()=>document.getElementById("gameEditor").classList.add("hide");document.getElementById("saveGame").onclick=async()=>{const name=document.getElementById("gName").value.trim(),slug=document.getElementById("gSlug").value.trim().toLowerCase(),msg=document.getElementById("gameMsg");if(!name||!/^[a-z0-9][a-z0-9-]{1,63}$/.test(slug)){msg.textContent="Проверь название и slug";return;}try{await api("POST",{action:"save_game",id:document.getElementById("gId").value||undefined,name,slug,image_url:document.getElementById("gImage").value.trim(),sort_order:Number(document.getElementById("gSort").value)||0,is_active:document.getElementById("gActive").checked});document.getElementById("gameEditor").classList.add("hide");await loadGames();}catch(e){msg.textContent=e.message;}};
document.getElementById("gamesList").onclick=async e=>{const edit=e.target.closest("[data-game-edit]"),toggle=e.target.closest("[data-game-toggle]"),del=e.target.closest("[data-game-delete]");if(edit){openGame(allGames.find(g=>g.id===edit.dataset.gameEdit));return;}try{if(toggle)await api("POST",{action:"save_game",id:toggle.dataset.gameToggle,name:allGames.find(g=>g.id===toggle.dataset.gameToggle).name,slug:allGames.find(g=>g.id===toggle.dataset.gameToggle).slug,image_url:allGames.find(g=>g.id===toggle.dataset.gameToggle).image_url||"",sort_order:allGames.find(g=>g.id===toggle.dataset.gameToggle).sort_order,is_active:toggle.dataset.active!=="true"});if(del){if(!confirm("Удалить игру?"))return;await api("POST",{action:"delete_game",id:del.dataset.gameDelete});}if(toggle||del)await loadGames();}catch(err){alert(err.message);}};
// V14: order search, bulk notices, and audit log.
function renderOrderSearch(rows){const el=document.getElementById("orderSearchResult");el.innerHTML=rows.length?rows.map(o=>{const u=o.kds_users||{};return '<div class="audit-row"><b>Заказ #'+esc(o.order_number)+'</b> · '+esc(labels[o.status]||o.status)+'<div class="muted">'+esc(o.product_name)+' · '+esc(o.duration_label)+'<br><b>'+esc(adminKadziNicknames[u.id||o.user_id]||u.first_name||'Пользователь')+'</b><br>KADZI ID: '+esc(formatAdminKadziId(u.id||o.user_id))+' · Telegram: '+esc(u.username?'@'+u.username:'—')+'<br>Telegram ID: '+esc(u.telegram_user_id||"—")+'<br>'+new Date(o.created_at).toLocaleString("ru-RU",{timeZone:"Europe/Moscow",hourCycle:"h23"})+' · '+money(o.amount_rub)+'</div></div>';}).join(""):'<div class="muted">Ничего не найдено.</div>';}
document.getElementById("orderSearchBtn").onclick=async()=>{const q=document.getElementById("orderSearch").value.trim();if(!q)return;const el=document.getElementById("orderSearchResult");el.textContent="Ищу…";try{const d=await api("POST",{action:"search_orders",query:q});await loadAdminKadziNicknames((d.orders||[]).map(o=>o.kds_users?.id||o.user_id));renderOrderSearch(d.orders||[]);}catch(e){el.textContent="Ошибка поиска: "+e.message;}};
document.getElementById("orderSearch").addEventListener("keydown",e=>{if(e.key==="Enter")document.getElementById("orderSearchBtn").click();});
document.getElementById("orderSearchClear").onclick=()=>{document.getElementById("orderSearch").value="";document.getElementById("orderSearchResult").innerHTML="";};

function renderStoreReviewSearchResult(data){const host=document.getElementById("storeReviewSearchResult"),order=data?.order,rating=data?.rating;if(!order){host.innerHTML='<div class="notice">Заказ с таким номером не найден.</div>';return;}const user=order.kds_users||{};host.innerHTML='<article class="market-admin-card"><h3>Заказ #'+esc(order.order_number)+'</h3><p>'+esc(order.product_name||order.product?.name||"Товар")+' · '+esc(order.duration_label||"")+' · '+esc(labels[order.status]||order.status||"")+'</p><p>Покупатель: <b>'+esc(user.first_name||"Пользователь")+'</b> · '+esc(user.username?'@'+user.username:'—')+' · Telegram ID '+esc(user.telegram_user_id||"—")+'</p>'+(rating?'<div style="margin:10px 0"><b>Оценка: '+Number(rating.stars)+' / 5 ★</b><div class="meta">Оставлена: '+(rating.created_at?new Date(rating.created_at).toLocaleString("ru-RU",{timeZone:"Europe/Moscow",hourCycle:"h23"}):"—")+'</div></div><div class="market-admin-actions"><button class="warn" data-store-rating-delete="'+esc(order.order_number)+'">Удалить оценку</button></div>':'<div class="notice">По этому заказу оценка ещё не оставлена.</div>')+'</article>';}
async function searchStoreReviewByOrder(){const query=document.getElementById("storeReviewOrderSearch").value.trim().replace(/^#/,""),host=document.getElementById("storeReviewSearchResult");if(!/^\d+$/.test(query)){host.innerHTML='<div class="notice">Введи числовой номер заказа магазина.</div>';return;}host.innerHTML='<div class="notice">Ищу заказ и его оценку…</div>';try{const data=await api("POST",{action:"search_store_rating_by_order",order_number:query});renderStoreReviewSearchResult(data);}catch(error){host.innerHTML='<div class="notice error">'+esc(error.message)+'</div>';}}
document.getElementById("storeReviewOrderSearchBtn")?.addEventListener("click",searchStoreReviewByOrder);document.getElementById("storeReviewOrderSearch")?.addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();searchStoreReviewByOrder();}});document.getElementById("storeReviewOrderSearchClear")?.addEventListener("click",()=>{document.getElementById("storeReviewOrderSearch").value="";document.getElementById("storeReviewSearchResult").innerHTML="";});document.getElementById("storeReviewSearchResult")?.addEventListener("click",async e=>{const button=e.target.closest("[data-store-rating-delete]");if(!button)return;const orderNumber=button.dataset.storeRatingDelete;if(!confirm("Удалить оценку заказа #"+orderNumber+"? Она перестанет участвовать в среднем рейтинге товара."))return;button.disabled=true;try{await api("POST",{action:"delete_store_rating_by_order",order_number:orderNumber});await searchStoreReviewByOrder();}catch(error){button.disabled=false;alert("Не удалось удалить оценку: "+error.message);}});
function setBulkStatusOptions(){setDropdown("bulkNoticeStatus",[{value:"",label:"Без статуса"},{value:"Ожидает обновления",label:"Ожидает обновления"},{value:"Технические работы",label:"Технические работы"}],"");}
document.getElementById("selectAllProducts").onclick=()=>{allProducts.forEach(p=>selectedProductIds.add(p.id));loadProducts();};
document.getElementById("clearProductSelection").onclick=()=>{selectedProductIds.clear();loadProducts();};
document.getElementById("productsList").addEventListener("change",e=>{const c=e.target.closest("[data-product-select]");if(!c)return;if(c.checked)selectedProductIds.add(c.dataset.productSelect);else selectedProductIds.delete(c.dataset.productSelect);});
document.getElementById("applyBulkNotice").onclick=async()=>{const ids=[...selectedProductIds],status=document.getElementById("bulkNoticeStatus").dataset.value||"",message=document.getElementById("bulkNoticeText").value.trim(),out=document.getElementById("bulkMsg");if(!ids.length){out.textContent="Сначала выбери товары.";return;}if(status&&!message){out.textContent="Добавь текст уведомления.";return;}try{await api("POST",{action:"bulk_product_notice",product_ids:ids,notice_status:status,notice_text:message});out.textContent="Обновлено товаров: "+ids.length;await loadProducts();}catch(e){out.textContent="Ошибка: "+e.message;}};
async function applyBulkDiscountMode(clearDiscounts){
 const ids=[...selectedProductIds],out=document.getElementById("bulkMsg"),raw=Number(document.getElementById("bulkDiscountPercent").value);
 if(!ids.length){out.textContent="Сначала выбери товары.";return;}
 if(!clearDiscounts&&(!Number.isFinite(raw)||raw<1||raw>90)){out.textContent="Укажи скидку от 1 до 90%.";return;}
 const targets=allProducts.filter(p=>ids.includes(String(p.id))||ids.includes(p.id));
 if(!targets.length){out.textContent="Не удалось найти выбранные товары. Обнови список.";return;}
 const actionLabel=clearDiscounts?"снять скидки со всех тарифов":"установить скидку "+raw+"% для всех тарифов";
 if(!confirm("Подтвердить: "+actionLabel+" у "+targets.length+" товаров?"))return;
 let done=0;out.textContent="Обновляю 0 из "+targets.length+"…";
 try{
  for(const p of targets){
   const source=p.kds_product_plans||p.plans||[];
   const plans=source.map((x,i)=>{
    const price=Number(x.price_rub??x.price??0);
    const discount=clearDiscounts?null:Math.round(price*(1-raw/100)*10)/10;
    return {duration_label:x.duration_label||x.name||x.title||("Тариф "+(i+1)),duration_days:Number(x.duration_days),price_rub:price,purchase_price_rub:Number(x.purchase_price_rub??x.cost_rub??0),discount_price_rub:discount,is_active:x.is_active!==false};
   });
   if(!plans.length)throw new Error("У товара "+p.name+" нет тарифов.");
   await api("POST",{action:"save_product",id:p.id,slug:p.slug,name:p.name,description:p.description||"",subtitle:p.subtitle||"Mod Menu",game_category:p.game_category,catalog_section:p.catalog_section||p.subcategory||"Донат",subcategory:p.subcategory||p.catalog_section||"Донат",image_url:p.image_url||"",delivery_instruction_url:p.delivery_instruction_url||"",delivery_instruction_urls:normalizeProductInstructionUrls(p),delivery_instruction_file_path:p.delivery_instruction_file_path||"",features:Array.isArray(p.features)?p.features:[],platform:p.platform||"Android",sort_order:Number(p.sort_order)||0,is_active:p.is_active!==false,notice_status:p.notice_status||"",notice_text:p.notice_text||"",plans});
   done++;out.textContent="Обновлено "+done+" из "+targets.length+"…";
  }
  out.textContent=(clearDiscounts?"Скидки сняты у ":"Скидка применена к ")+done+" товарам.";
  await loadProducts();
 }catch(e){out.textContent="Обработано "+done+" из "+targets.length+". Ошибка: "+e.message;await loadProducts();}
}
document.getElementById("applyBulkDiscount").onclick=()=>applyBulkDiscountMode(false);
document.getElementById("clearBulkDiscount").onclick=()=>applyBulkDiscountMode(true);
function auditDetailsHuman(details){
 const names={product_id:"ID товара",plan_id:"ID тарифа",price_rub:"Цена",cost_rub:"Закупочная цена",old_price:"Старая цена",new_price:"Новая цена",quantity:"Количество",status:"Статус",is_active:"Активность",title:"Название",name:"Название",slug:"Slug",game:"Игра",section:"Раздел",subcategory:"Подраздел",platform:"Платформа",order_id:"ID заказа",order_number:"Номер заказа",user_id:"ID пользователя",telegram_user_id:"Telegram ID",reason:"Причина",action:"Действие",amount_rub:"Сумма",duration_days:"Длительность (дни)"
 };
 const flatten=(obj,prefix="")=>{if(obj==null)return [];if(typeof obj!=="object")return [[prefix, String(obj)]];return Object.entries(obj).flatMap(([k,v])=>flatten(v,prefix?prefix+" / "+(names[k]||k):(names[k]||k)));};
 try{const parsed=typeof details==="string"?JSON.parse(details):details;const rows=flatten(parsed);return rows.length?rows.map(([k,v])=>'<div class="planline"><b>'+esc(k)+'</b>: '+esc(v)+'</div>').join(""):'<span class="muted">Подробностей нет</span>';}catch(_){return '<div class="muted">'+esc(String(details||"Подробностей нет"))+'</div>';}
}
async function loadAudit(){const el=document.getElementById("auditList");el.innerHTML='<div class="notice">Загрузка…</div>';try{const d=await api("GET",null,"audit");const rows=d.entries||[];el.innerHTML=rows.length?rows.map(x=>'<div class="panel audit-row"><b>'+esc(x.action)+'</b><div class="muted">'+esc(x.target_type||"—")+' · '+esc(x.target_id||"—")+'<br>Администратор: '+esc(x.admin_telegram_id)+'<br>'+new Date(x.created_at).toLocaleString("ru-RU",{timeZone:"Europe/Moscow",hourCycle:"h23"})+'</div><div class="audit-details">'+auditDetailsHuman(x.details||{})+'</div></div>').join(""):'<div class="empty">Записей пока нет</div>'; }catch(e){el.innerHTML='<div class="notice error">'+esc(e.message)+'</div>';}}
document.getElementById("reloadAudit").onclick=loadAudit;
let selectedUser=null;
let adminKadziNicknames={},adminKadziNicknameChanged={};
function formatAdminKadziId(userId){const compact=String(userId||'').replace(/-/g,'').toUpperCase();return /^[0-9A-F]{32}$/.test(compact)?'KDS-'+compact.slice(0,12):'—';}

async function loadAdminKadziNicknames(userIds){
 const ids=[...new Set((userIds||[]).filter(Boolean).map(String))];
 if(!ids.length)return;
 for(let offset=0;offset<ids.length;offset+=100){
  const batch=ids.slice(offset,offset+100);
  try{
   const url='/api/web/marketplace?section=presence&user_ids='+encodeURIComponent(batch.join(','));
   const r=await fetch(url,{method:'GET',headers:adminAuthHeaders()});
   if(!r.ok)continue;
   const d=await r.json();
   for(const p of d.presence||[])if(p.user_id&&p.seller_nickname){adminKadziNicknames[p.user_id]=p.seller_nickname;adminKadziNicknameChanged[p.user_id]=p.nickname_changed_at===null?false:(p.nickname_changed_at?true:null);}
  }catch(e){console.warn('KADZI nickname lookup:',e);}
 }
}
function renderUserPicker(rows,container){
 const users=rows||[];
 container.innerHTML=users.length?users.map(u=>{const id=u.id||u.user_id;return '<div class="audit-row"><b>'+esc(adminKadziNicknames[id]||u.seller_nickname||'Никнейм не загружен')+'</b><div class="muted">Смена никнейма: '+(adminKadziNicknameChanged[id]===true?'уже использована':adminKadziNicknameChanged[id]===false?'доступна':'статус не получен')+'<br>KADZI ID: '+esc(u.kadzi_id||formatAdminKadziId(id))+' · Telegram: '+esc(u.username?'@'+u.username:'—')+'<br>Telegram ID: '+esc(u.telegram_user_id)+' · Имя: '+esc(u.first_name||'—')+' · Баланс: '+money(u.balance_rub)+'<br>Регистрация: '+(u.created_at?new Date(u.created_at).toLocaleString('ru-RU',{timeZone:"Europe/Moscow",hourCycle:"h23"}):'—')+'</div><div class="actions"><button class="primary" data-admin-openuser="'+esc(u.telegram_user_id)+'">Открыть пользователя</button></div></div>';}).join(''):'<div class="empty">Пользователи не найдены.</div>';
}
function renderWalletTransactions(rows,container){
 container.innerHTML=rows.length?rows.map(t=>{const u=t.kds_users||{},amount=Number(t.amount_rub||0),label=amount>0?'Пополнение':'Списание';return '<div class="audit-row"><b class="'+(amount>=0?'':'error')+'">'+(amount>0?'+':'')+money(amount)+'</b> · '+esc(label)+'<div class="muted"><b>'+esc(adminKadziNicknames[u.id||u.user_id]||u.first_name||'Пользователь')+'</b><br>KADZI ID: '+esc(formatAdminKadziId(u.id||u.user_id))+' · '+esc(u.username?'@'+u.username:'—')+'<br>Telegram ID: '+esc(u.telegram_user_id||'—')+'<br>Баланс после операции: '+money(t.balance_after_rub)+'<br>'+new Date(t.created_at).toLocaleString('ru-RU',{timeZone:"Europe/Moscow",hourCycle:"h23"})+'<br>'+esc(t.note||'Без комментария')+'</div><div class="actions"><button data-admin-openuser="'+esc(u.telegram_user_id||'')+'">Открыть пользователя</button></div></div>';}).join(''):'<div class="empty">Ручных пополнений и списаний пока нет.</div>';
}
async function openAdminUserById(id){
 const out=document.getElementById('userResult');out.innerHTML='<div class="muted">Открываю профиль…</div>';document.getElementById('userSearch').value=String(id);
 try{const d=await api('POST',{action:'search_user',query:String(id)});const u=d.user||d.users?.[0];if(!u)throw new Error('USER_NOT_FOUND');await renderSelectedAdminUser(u);out.scrollIntoView({behavior:'smooth',block:'start'});}
 catch(e){out.innerHTML='<div class="meta error">'+esc(e.message)+'</div>';}
}
async function renderSelectedAdminUser(u){
 selectedUser=u;const out=document.getElementById('userResult');await loadAdminKadziNicknames([u.id||u.user_id]);const platformNickname=adminKadziNicknames[u.id||u.user_id]||'Никнейм не найден';
 out.innerHTML='<div class="stat" style="margin-top:8px"><small>Профиль пользователя</small><strong style="font-size:16px">'+esc(platformNickname)+' · '+esc(u.first_name||'Пользователь без имени')+'</strong><div class="meta">Смена никнейма: '+(adminKadziNicknameChanged[u.id||u.user_id]===true?'использована':adminKadziNicknameChanged[u.id||u.user_id]===false?'доступна':'статус не получен')+'</div><div class="meta">KADZI ID: '+esc(u.kadzi_id||formatAdminKadziId(u.id||u.user_id))+' · Telegram username: '+esc(u.username?'@'+u.username:'—')+'<br>Telegram ID: '+esc(u.telegram_user_id)+'</div><div class="price">Баланс: '+money(u.balance_rub)+'</div><div class="meta">Пополнения: '+money(u.topup_balance_rub)+' · Заработок: '+money(u.earnings_balance_rub)+' · На удержании: '+money(u.frozen_balance_rub)+'</div><div class="meta">Администратор может списать также удержанные средства. Максимум: '+money(Number(u.balance_rub||0)+Number(u.frozen_balance_rub||0))+'</div><div class="actions"><button data-copy-user-id="'+esc(u.telegram_user_id)+'">Копировать ID</button></div></div>'+
 '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:10px"><input id="balanceAmount" type="text" inputmode="decimal" placeholder="Например, 100,1 ₽"><input id="balanceReason" placeholder="Причина операции"></div>'+
 '<div style="margin-top:12px;padding:12px;border:1px solid #37c97866;border-radius:11px;background:#10251b"><label for="balanceCreditSource" style="display:block;color:#8be0ad;font-size:13px;font-weight:800;margin-bottom:8px">ТИП НАЧИСЛЕНИЯ — выбери перед нажатием «Начислить»</label><select id="balanceCreditSource" aria-label="Куда зачислить средства" style="display:block;width:100%;min-height:46px;background:#090909;border:2px solid #37c978;border-radius:9px;padding:11px;color:white;font-size:15px;font-weight:700"><option value="topup">💳 В ПОПОЛНЕНИЯ</option><option value="earnings">💰 В ЗАРАБОТОК</option></select><div style="color:#b8c8bd;font-size:11px;line-height:1.5;margin-top:7px">Этот выбор применяется только к кнопке «Начислить». При списании тип не используется.</div></div>'+
 '<div class="actions"><button class="good" data-balance="credit">＋ Начислить</button><button class="warn" data-balance="debit">− Списать</button></div>'+
 '<div class="panel" style="margin-top:12px"><b>Финансовая история пользователя</b><div id="selectedUserWalletHistory" class="muted">Загрузка истории…</div></div>';
 const hist=document.getElementById('selectedUserWalletHistory');
 try{const d=await api('POST',{action:'list_user_wallet_transactions',telegram_user_id:u.telegram_user_id});renderWalletTransactionsForUser(d.transactions||[],hist);}catch(e){hist.innerHTML='<div class="meta error">История недоступна: '+esc(e.message)+'</div>';}
}
function renderWalletTransactionsForUser(rows,container){
 container.innerHTML=rows.length?rows.map(t=>{const amount=Number(t.amount_rub||0);return '<div class="audit-row"><b class="'+(amount>=0?'':'error')+'">'+(amount>0?'+':'')+money(amount)+'</b><div class="muted">'+esc(t.kind||'Операция')+' · Баланс после: '+money(t.balance_after_rub)+'<br>'+new Date(t.created_at).toLocaleString('ru-RU',{timeZone:"Europe/Moscow",hourCycle:"h23"})+'<br>'+esc(t.note||'')+'</div></div>';}).join(''):'<div class="empty">История операций пользователя пуста.</div>';
}
document.getElementById('userFind').onclick=async()=>{
 const query=document.getElementById('userSearch').value.trim(),out=document.getElementById('userResult');if(!query){out.innerHTML='<div class="meta error">Введи ник KADZI, KADZI ID, Telegram ID, @username или имя.</div>';return;}out.innerHTML='<div class="meta">Поиск…</div>';
 try{const d=await api('POST',{action:'search_user',query});const users=d.users|| (d.user?[d.user]:[]);if(users.length===1){await renderSelectedAdminUser(users[0]);return;}selectedUser=null;renderUserPicker(users,out);}
 catch(e){selectedUser=null;out.innerHTML='<div class="meta error">'+esc(e.message)+'</div>';}
};
document.getElementById('userSearch').addEventListener('keydown',e=>{if(e.key==='Enter')document.getElementById('userFind').click();});
document.getElementById('userResult').onclick=async e=>{
 const open=e.target.closest('[data-admin-openuser]');if(open){await openAdminUserById(open.dataset.adminOpenuser);return;}
 const copy=e.target.closest('[data-copy-user-id]');if(copy){try{await navigator.clipboard.writeText(String(copy.dataset.copyUserId));alert('Telegram ID скопирован');}catch(_){prompt('Скопируй Telegram ID:',copy.dataset.copyUserId);}return;}
 const b=e.target.closest('button[data-balance]');if(!b||!selectedUser)return;
 const amount=parseRubInput(document.getElementById('balanceAmount').value),reason=document.getElementById('balanceReason').value.trim();if(!validRubAmount(amount)){alert('Введи сумму больше нуля, максимум с одной цифрой после запятой');return;}if(!reason){alert('Укажи причину операции');return;}
 const action=b.dataset.balance,creditSource=action==='credit'?(document.getElementById('balanceCreditSource')?.value||'topup'):'topup',verb=action==='credit'?'начислить ('+(creditSource==='earnings'?'в заработок':'в пополнения')+')':'списать';if(action==='credit'&&!['topup','earnings'].includes(creditSource)){alert('Выбери тип начисления: в пополнения или в заработок.');return;}if(!confirm('Подтвердить: '+verb+' '+money(amount)+' пользователю '+selectedUser.telegram_user_id+'?'))return;b.disabled=true;
 try{const d=await api('POST',{action:'adjust_balance',telegram_user_id:selectedUser.telegram_user_id,amount_rub:amount,operation:action,credit_source:creditSource,reason});alert('Готово. Новый баланс: '+money(d.result.balance_rub));await openAdminUserById(selectedUser.telegram_user_id);await loadAdminWalletHistory();}
 catch(err){alert(err.message);b.disabled=false;}
};
document.getElementById('adminUsersResult').onclick=async e=>{const b=e.target.closest('[data-admin-openuser]');if(b)await openAdminUserById(b.dataset.adminOpenuser);};
async function loadAdminUsers(filter){const out=document.getElementById('adminUsersResult');out.innerHTML='<div class="meta">Загрузка пользователей…</div>';try{const d=await api('POST',{action:'list_admin_users',filter});await loadAdminKadziNicknames((d.users||[]).map(u=>u.id||u.user_id));renderUserPicker(d.users||[],out);}catch(e){out.innerHTML='<div class="meta error">'+esc(e.message)+'</div>';}}
document.getElementById('loadRecentUsers').onclick=()=>loadAdminUsers('recent');
async function loadAdminWalletHistory(){const out=document.getElementById('adminWalletHistory');out.innerHTML='<div class="meta">Загрузка финансовой истории…</div>';try{const d=await api('POST',{action:'list_admin_balance_history'});await loadAdminKadziNicknames((d.transactions||[]).map(t=>t.kds_users?.id||t.kds_users?.user_id));renderWalletTransactions(d.transactions||[],out);}catch(e){out.innerHTML='<div class="meta error">'+esc(e.message)+'</div>';}}
document.getElementById('reloadAdminWalletHistory').onclick=loadAdminWalletHistory;
document.getElementById('adminWalletHistory').onclick=async e=>{const b=e.target.closest('[data-admin-openuser]');if(b&&b.dataset.adminOpenuser)await openAdminUserById(b.dataset.adminOpenuser);};
document.getElementById("backToStore").onclick=()=>{location.href="https://www.kadzistore.com/";};
async function refreshAdminActiveSection(){
 const button=document.getElementById("reload");
 const sections=["ordersSection","productsSection","inventorySection","announcementsSection","gamesSection","analyticsSection","auditSection","marketplaceSection","mediaPartnersSection","amlSection","withdrawalsSection","sanctionsSection","supplierSection","KDSoxideSection"];
 const active=sections.find(id=>{const el=document.getElementById(id);return el&&!el.classList.contains("hide");})||"ordersSection";
 const loaders={
  ordersSection:()=>Promise.all([load(),loadAdminWalletHistory()]),
  productsSection:loadProducts,
  inventorySection:loadInventory,
  announcementsSection:()=>Promise.all([loadAnnouncements(),loadBroadcastHistory()]),
  gamesSection:()=>Promise.all([loadGames(),loadCategories()]),
  analyticsSection:loadAnalytics,
  auditSection:loadAudit,
  marketplaceSection:loadMarketplaceAdmin,
  mediaPartnersSection:loadMediaAdmin,
  amlSection:loadAmlAdmin,
  withdrawalsSection:loadAdminWithdrawals,
  sanctionsSection:loadSanctionHistory,
  supplierSection:loadKDSbot,
  KDSoxideSection:loadKDSoxide
 };
 const original=button.textContent;
 button.disabled=true;button.textContent="Обновляем…";button.setAttribute("aria-busy","true");
 try{await loaders[active]();}
 catch(error){alert("Не удалось обновить раздел: "+(error?.message||error));}
 finally{button.disabled=false;button.textContent=original||"↻ Обновить";button.removeAttribute("aria-busy");}
}
document.getElementById("reload").onclick=refreshAdminActiveSection;
// V39: background admin warm-up is sequential, resumable and yielded to the browser between sections.
(function scheduleAdminWorkspaceWarmup(){
 const connection=navigator.connection||navigator.mozConnection||navigator.webkitConnection;
 if(connection?.saveData||/^(slow-)?2g$/.test(connection?.effectiveType||''))return;
 const jobs=[
  ['products',()=>loadProducts()],
  ['inventory',()=>loadInventory()],
  ['games and categories',()=>Promise.all([loadGames(),loadCategories()])],
  ['announcements',()=>Promise.all([loadAnnouncements(),loadBroadcastHistory()])],
  ['marketplace',()=>loadMarketplaceAdmin()],
  ['media',()=>loadMediaAdmin()],
  ['analytics',()=>loadAnalytics()],
  ['audit',()=>loadAudit()],
  ['supplier KDSbot',()=>loadKDSbot()],
  ['supplier KDSoxide',()=>loadKDSoxide()]
 ];
 let index=0,running=false,completed=new Set();
 const next=()=>{
  if(running||index>=jobs.length||document.visibilityState!=='visible')return;
  running=true;const [name,job]=jobs[index++];const started=performance.now();
  Promise.resolve().then(job).catch(error=>console.warn('KADZI admin '+name+' preload:',error?.message||error)).finally(()=>{
   completed.add(name);running=false;
   window.kdsPerfMark?.('admin-preload-'+name,performance.now()-started);
   if(index<jobs.length){if('requestIdleCallback'in window)window.requestIdleCallback(next,{timeout:2400});else window.setTimeout(next,1100);}
  });
 };
 const begin=()=>{if(document.visibilityState==='visible'&&!running&&index<jobs.length){if('requestIdleCallback'in window)window.requestIdleCallback(next,{timeout:2600});else window.setTimeout(next,1800);}};
 if(document.readyState==='complete')begin();else window.addEventListener('load',begin,{once:true});
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')begin();});
})();
document.getElementById("filters").onclick=e=>{const b=e.target.closest("button[data-filter]");if(!b)return;filter=b.dataset.filter;document.querySelectorAll("[data-filter]").forEach(x=>x.classList.toggle("primary",x===b));render();};
document.getElementById("orders").onclick=async e=>{
 const b=e.target.closest("button[data-act]");if(!b)return;const id=b.dataset.id,act=b.dataset.act;
 try{
  b.disabled=true;
  if(act==="start")await api("POST",{action:"start",order_id:id});
  if(act==="dispatch")await api("POST",{action:"dispatch",order_id:id});
  if(act==="refund"){const reason=prompt("Причина отмены и возврата:");if(!reason){b.disabled=false;return;}await api("POST",{action:"refund",order_id:id,reason});}
  if(act==="fulfill"){
   const data=await openDeliveryDialog(id);if(!data){b.disabled=false;return;}
   await api("POST",{action:"fulfill",order_id:id,delivery_type:data.delivery_type,message:data.message||null,download_url:data.download_url||null,storage_path:data.storage_path||null,instruction:data.instruction||null});
  }
  await load();
 }catch(err){alert(err.message);b.disabled=false;}
};
async function openDeliveryDialog(orderId){const order=allOrders.find(x=>String(x.id)===String(orderId));const defaultInstruction=String(order?.delivery_instruction_url||"");return new Promise(resolve=>{const wrap=document.createElement("div");wrap.className="modal-backdrop";wrap.innerHTML='<div class="modal-card"><div class="number">Выдача товара</div><div class="field"><label>Тип выдачи</label><div class="dropdown glass-dropdown"><input id="deliveryType" type="text" readonly placeholder="Выбери тип"><div class="dropdown-menu"></div></div></div><div class="field" id="deliveryTextWrap"><label>Текст / ключ</label><textarea id="deliveryText" rows="4" placeholder="Вставь ключ или сообщение"></textarea></div><div class="field hide" id="deliveryFileWrap"><label>Файл для покупателя (например APK)</label><input class="file-pick" id="deliveryFile" type="file" accept=".apk,.zip,.pdf,.txt,.rar,.7z,.ipa,.exe,.dmg,.pkg"><div class="muted">Файл будет прикреплён к заказу.</div></div><div class="field hide" id="deliveryUrlWrap"><label>Ссылка на скачивание</label><input id="deliveryUrl" type="url" placeholder="https://..."></div><div class="field"><label>Инструкция / Google Drive (необязательно)</label><input id="deliveryInstruction" type="url" value="'+esc(defaultInstruction)+'" placeholder="https://drive.google.com/file/d/..."></div><div class="actions"><button class="primary" id="deliverySubmit">Подтвердить выдачу</button><button id="deliveryCancel">Отмена</button></div><div id="deliveryMsg" class="muted"></div></div>';document.body.appendChild(wrap);const finish=v=>{wrap.remove();resolve(v)};setDropdown("deliveryType",[{value:"activation_key",label:"Ключ / текст"},{value:"file",label:"Файл (APK и другие)"},{value:"download_link",label:"Ссылка на скачивание"}],"activation_key");const sync=()=>{const t=document.getElementById("deliveryType").dataset.value||"activation_key";document.getElementById("deliveryTextWrap").classList.toggle("hide",t==="file");document.getElementById("deliveryFileWrap").classList.toggle("hide",t!=="file");document.getElementById("deliveryUrlWrap").classList.toggle("hide",t!=="download_link");};wrap.addEventListener("click",e=>{if(e.target.closest("[data-option-value]"))setTimeout(sync,0);});sync();document.getElementById("deliveryCancel").onclick=()=>finish(null);document.getElementById("deliverySubmit").onclick=async()=>{const t=document.getElementById("deliveryType").dataset.value||"activation_key",message=document.getElementById("deliveryText").value.trim(),file=document.getElementById("deliveryFile").files[0],url=document.getElementById("deliveryUrl").value.trim(),instruction=document.getElementById("deliveryInstruction").value.trim(),msg=document.getElementById("deliveryMsg");try{let storage_path="";if(t==="activation_key"&&!message)throw new Error("Введи текст или ключ.");if(t==="file"){if(!file)throw new Error("Выбери файл.");msg.textContent="Загружаю файл через защищённый сервер…";const uploadUrl="/api/web/admin?api=1&action=upload_delivery_file&order_id="+encodeURIComponent(orderId)+"&file_name="+encodeURIComponent(file.name)+"&file_size="+file.size;const r=await fetch(uploadUrl,{method:"POST",headers:adminAuthHeaders({"Content-Type":file.type||"application/octet-stream"}),body:file});const uploadData=await r.json().catch(()=>({}));if(!r.ok)throw new Error(uploadData.error||uploadData.message||"Не удалось загрузить файл в хранилище.");if(!uploadData.storage_path)throw new Error("Сервер не вернул путь загруженного файла.");storage_path=uploadData.storage_path;}if(t==="download_link"&&!/^https:\/\//i.test(url))throw new Error("Укажи HTTPS-ссылку.");if(instruction&&!/^https:\/\//i.test(instruction))throw new Error("Инструкция должна быть HTTPS-ссылкой.");finish({delivery_type:t,message,download_url:t==="download_link"?url:"",storage_path,instruction});}catch(e){msg.textContent=e.message;}};});}
document.getElementById("pPlatform").value="Android";
setBulkStatusOptions();
if(!initData){document.getElementById("orders").innerHTML='<div class="notice error">Открой эту страницу через Telegram Mini App, чтобы подтвердить администратора.</div>';}
else load();
loadAdminWalletHistory();
const MARKET_API="/api/web/marketplace";
let marketAdminDisputes=[],marketAdminOrders=[],marketAdminListings=[],marketAdminCurrentDispute=null,marketAdminUserId=null,marketListingFilter="active",marketOrderFilter="all";
async function marketAdminApi(method="GET",body=null,section="bootstrap",params={}){
 const q=new URLSearchParams({section,...Object.fromEntries(Object.entries(params).filter(([,v])=>v!==undefined&&v!==null&&v!==""))});
 const r=await fetch(MARKET_API+"?"+q.toString(),{method,cache:"no-store",headers:adminAuthHeaders({"Content-Type":"application/json"}),body:body?JSON.stringify(body):undefined});
 let d={};try{d=await r.json()}catch(_){}if(!r.ok)throw new Error(d.error||"Ошибка маркетплейса");return d;
}
function renderMarketplaceReviewSearchResult(data){const host=document.getElementById("marketReviewSearchResult"),order=data?.order,review=data?.review;if(!order){host.innerHTML='<div class="notice">Заказ маркетплейса с таким номером не найден.</div>';return;}const buyer=order.buyer||{},seller=order.seller||{},base='<article class="market-admin-card"><h3>Заказ #'+esc(order.order_code||"")+'</h3><p>'+esc(order.listing_title||"Товар")+' · '+money(order.total_rub||0)+' · '+esc(order.status||"")+'</p><p>Покупатель: <b>'+esc(buyer.seller_nickname||buyer.first_name||"Покупатель")+'</b> · '+esc(buyer.username?'@'+buyer.username:'—')+'</p><p>Продавец: <b>'+esc(seller.seller_nickname||seller.first_name||"Продавец")+'</b> · '+esc(seller.username?'@'+seller.username:'—')+'</p>'+(review?'<div style="margin-top:11px;padding-top:10px;border-top:1px solid #ffffff18"><b>Отзыв покупателя: '+Number(review.stars)+' / 5 ★</b><div class="meta">'+(review.created_at?new Date(review.created_at).toLocaleString("ru-RU",{timeZone:"Europe/Moscow",hourCycle:"h23"}):"—")+'</div><p style="white-space:pre-wrap;overflow-wrap:anywhere">'+esc(review.review_text||"Без текстового комментария")+'</p><p><b>Статус:</b> '+(review.is_hidden?'Скрыт из рейтинга продавца':'Показывается и участвует в рейтинге')+'</p><div class="market-admin-actions"><button class="'+(review.is_hidden?'primary':'warn')+'" data-market-review-visibility="'+(review.is_hidden?'false':'true')+'" data-market-review-order="'+esc(order.id)+'">'+(review.is_hidden?'Вернуть отзыв в рейтинг':'Скрыть отзыв из рейтинга')+'</button></div></div>':'<div class="notice" style="margin-top:10px">Сделка найдена, но покупатель ещё не оставил отзыв.</div>')+'</article>';host.innerHTML=base;}
async function searchMarketplaceReviewByOrder(){const query=document.getElementById("marketReviewOrderSearch").value.trim().replace(/^#/,""),host=document.getElementById("marketReviewSearchResult");if(!query||query.length>100){host.innerHTML='<div class="notice">Введи номер заказа маркетплейса.</div>';return;}host.innerHTML='<div class="notice">Ищу сделку и отзыв…</div>';try{const data=await api("POST",{action:"search_marketplace_review_by_order",order_code:query});renderMarketplaceReviewSearchResult(data);}catch(error){host.innerHTML='<div class="notice error">'+esc(error.message)+'</div>';}}
document.getElementById("marketReviewOrderSearchBtn")?.addEventListener("click",searchMarketplaceReviewByOrder);document.getElementById("marketReviewOrderSearch")?.addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();searchMarketplaceReviewByOrder();}});document.getElementById("marketReviewOrderSearchClear")?.addEventListener("click",()=>{document.getElementById("marketReviewOrderSearch").value="";document.getElementById("marketReviewSearchResult").innerHTML="";});document.getElementById("marketReviewSearchResult")?.addEventListener("click",async e=>{const button=e.target.closest("[data-market-review-visibility]");if(!button)return;const isHidden=button.dataset.marketReviewVisibility==="true",orderId=button.dataset.marketReviewOrder,reason=isHidden?(prompt("Почему скрываешь отзыв? Укажи, в чём он недостоверен (необязательно):")||""):"";if(isHidden&&!confirm("Скрыть отзыв? Он перестанет влиять на средний рейтинг и статистику продавца."))return;if(!isHidden&&!confirm("Вернуть отзыв в публичный рейтинг продавца?"))return;button.disabled=true;try{await api("POST",{action:"set_marketplace_review_visibility",order_id:orderId,is_hidden:isHidden,reason});await searchMarketplaceReviewByOrder();}catch(error){button.disabled=false;alert("Не удалось изменить видимость отзыва: "+error.message);}});

async function loadMarketplaceAdmin(){
 const targets=["marketplaceDisputes","marketplaceListings","marketplaceOrders"];
 targets.forEach(id=>document.getElementById(id).innerHTML='<div class="notice">Загружаю данные…</div>');
 try{
  const [boot,d,l,o]=await Promise.all([marketAdminApi("GET",null,"bootstrap"),marketAdminApi("GET",null,"admin_disputes"),marketAdminApi("GET",null,"admin_listings"),marketAdminApi("GET",null,"admin_orders")]);
  marketAdminUserId=boot.user?.id||null;marketAdminDisputes=d.disputes||[];marketAdminListings=l.listings||[];marketAdminOrders=o.orders||[];
  renderMarketplaceAdmin();
 }catch(e){targets.forEach(id=>document.getElementById(id).innerHTML='<div class="notice error">'+esc(e.message)+'</div>');}
}
function renderMarketplaceAdmin(){
 const disputes=document.getElementById("marketplaceDisputes");
 disputes.innerHTML=marketAdminDisputes.length?marketAdminDisputes.map(x=>{const o=x.kds_marketplace_orders||{},l=o.kds_marketplace_listings||{},buyer=o.buyer||{},seller=o.seller||{};return '<article class="market-admin-card"><h3>Спор по заказу #'+esc(o.order_code||"")+'</h3><p>'+esc(l.title||"Товар")+' · '+money(o.total_rub||0)+' · '+esc(o.status||"")+'</p><p>Покупатель: <b>'+esc(buyer.seller_nickname||'Покупатель')+'</b> · '+esc(buyer.kadzi_id||formatAdminKadziId(o.buyer_id))+' · '+esc(buyer.username?'@'+buyer.username:'—')+' · TG '+esc(buyer.telegram_user_id||'—')+'</p><p>Продавец: <b>'+esc(seller.seller_nickname||'Продавец')+'</b> · '+esc(seller.kadzi_id||formatAdminKadziId(o.seller_id))+' · '+esc(seller.username?'@'+seller.username:'—')+' · TG '+esc(seller.telegram_user_id||'—')+'</p><p>Причина не требуется.</p><p>Открыт: '+new Date(x.created_at).toLocaleString("ru-RU",{timeZone:"Europe/Moscow",hourCycle:"h23"})+'</p><div class="market-admin-actions"><button class="primary" data-market-chat="'+esc(o.id||x.order_id)+'">Открыть переписку</button><button data-market-verdict="buyer" data-market-order="'+esc(o.id||x.order_id)+'">Решить в пользу покупателя</button><button data-market-verdict="seller" data-market-order="'+esc(o.id||x.order_id)+'">Решить в пользу продавца</button></div></article>';}).join(""):'<div class="notice">Открытых споров нет.</div>';
 const listings=document.getElementById("marketplaceListings");
 const statusLabels={active:"Активно",paused:"Приостановлено",under_review:"На проверке",sold:"Продано",removed:"Снято",inactive:"Неактивно"};
 const visibleListings=marketListingFilter==="all"?marketAdminListings:marketAdminListings.filter(x=>String(x.status||"").toLowerCase()===marketListingFilter);
 document.querySelectorAll("#marketListingFilters [data-market-filter]").forEach(b=>b.classList.toggle("primary",b.dataset.marketFilter===marketListingFilter));
 listings.innerHTML=visibleListings.length?visibleListings.map(x=>'<article class="market-admin-card"><h3>'+esc(x.title)+'</h3><p>'+esc(x.kds_games?.name||"Игра")+' · '+esc(x.kds_marketplace_categories?.category_name||"Категория")+' · продавец: <b>'+esc(x.seller_nickname)+'</b></p><p>KADZI ID: '+esc(x.seller_kadzi_id||formatAdminKadziId(x.seller_id))+' · Telegram: '+esc(x.seller_username?'@'+x.seller_username:'—')+' · TG ID: '+esc(x.seller_telegram_user_id||'—')+'</p><p>'+money(x.unit_price_rub)+(x.pricing_mode==="per_g"?" / G":"")+' · остаток: '+esc(x.quantity_available)+' · статус: '+esc(statusLabels[x.status]||x.status)+'</p><div class="market-admin-actions">'+(x.status!=="active"?'<button class="primary" data-market-listing-status="active" data-market-listing="'+esc(x.id)+'">Опубликовать</button>':'')+(x.status!=="paused"?'<button data-market-listing-status="paused" data-market-listing="'+esc(x.id)+'">Приостановить</button>':'')+(x.status!=="under_review"?'<button data-market-listing-status="under_review" data-market-listing="'+esc(x.id)+'">На проверку</button>':'')+(x.status!=="removed"?'<button class="warn" data-market-listing-status="removed" data-market-listing="'+esc(x.id)+'">Снять с продажи</button>':'')+'</div></article>').join(""):'<div class="notice">Нет объявлений с выбранным статусом.</div>';
 const orders=document.getElementById("marketplaceOrders");
 const orderStatus=x=>String(x.status||"").toLowerCase();
 const filteredOrders=marketAdminOrders.filter(x=>marketOrderFilter==="all"||(marketOrderFilter==="active"&&["pending","paid","processing","in_delivery","delivering","shipping","awaiting_confirmation"].includes(orderStatus(x)))||(marketOrderFilter==="delivered"&&orderStatus(x)==="delivered")||(marketOrderFilter==="completed"&&["completed","confirmed","fulfilled"].includes(orderStatus(x)))||(marketOrderFilter==="cancelled"&&["cancelled","refunded"].includes(orderStatus(x))));
 document.querySelectorAll("#marketOrderFilters [data-market-order-filter]").forEach(b=>b.classList.toggle("primary",b.dataset.marketOrderFilter===marketOrderFilter));
 const turnover=marketAdminOrders.filter(x=>!["cancelled","refunded"].includes(orderStatus(x))).reduce((a,x)=>a+Number(x.total_rub||0),0);
 const estimate=turnover-(turnover/1.1);
 document.getElementById("marketStatTurnover").textContent=money(turnover);
 document.getElementById("marketStatIncome").textContent=money(estimate);
 document.getElementById("marketStatCount").textContent=marketAdminOrders.length;
 document.getElementById("marketStatDone").textContent=marketAdminOrders.filter(x=>["delivered","completed","confirmed","fulfilled"].includes(orderStatus(x))).length;
 orders.innerHTML=filteredOrders.length?filteredOrders.map(x=>'<article class="market-admin-card"><h3>Заказ #'+esc(x.order_code)+'</h3><p>'+esc(x.kds_marketplace_listings?.title||"Лот")+' · '+esc(x.kds_marketplace_listings?.kds_games?.name||"Игра")+'</p><p>Покупатель: <b>'+esc(x.buyer?.seller_nickname||'Покупатель')+'</b> · '+esc(x.buyer?.kadzi_id||formatAdminKadziId(x.buyer_id))+' · '+esc(x.buyer?.username?'@'+x.buyer.username:'—')+' · TG '+esc(x.buyer?.telegram_user_id||'—')+'</p><p>Продавец: <b>'+esc(x.seller?.seller_nickname||'Продавец')+'</b> · '+esc(x.seller?.kadzi_id||formatAdminKadziId(x.seller_id))+' · '+esc(x.seller?.username?'@'+x.seller.username:'—')+' · TG '+esc(x.seller?.telegram_user_id||'—')+'</p><p>'+money(x.total_rub)+' · '+esc(x.status)+' · '+new Date(x.created_at).toLocaleString("ru-RU",{timeZone:"Europe/Moscow",hourCycle:"h23"})+'</p><div class="market-admin-actions"><button data-market-chat-order="'+esc(x.id)+'">Открыть чат</button>'+(x.status==="delivered"?'<button class="primary" data-market-admin-confirm="'+esc(x.id)+'">Подтвердить заказ</button>':"")+'</div></article>').join(""):'<div class="notice">Нет сделок с выбранным фильтром.</div>';

}
async function openMarketplaceSupport(orderId){
 const dispute=marketAdminDisputes.find(x=>(x.kds_marketplace_orders?.id||x.order_id)===orderId);
 const order=marketAdminOrders.find(x=>x.id===orderId);
 if(!dispute&&!order)return;
 const o=dispute?.kds_marketplace_orders||order||{};
 marketAdminCurrentDispute={...(dispute||{}),order_id:orderId,kds_marketplace_orders:o};
 document.getElementById("marketChatModalTitle").textContent=(dispute?"Чат спора · ":"Чат заказа · ")+"#"+(o.order_code||"");
 const overlay=document.getElementById("marketAdminChatOverlay");overlay.classList.remove("hide");document.body.style.overflow="hidden";
 const feed=document.getElementById("marketChatModalMessages");feed.innerHTML='<div class="notice">Загрузка переписки…</div>';
 const d=await marketAdminApi("GET",null,"messages",{order_id:orderId});
 const msgs=d.messages||[];let nickById={};
 for(const listing of marketAdminListings){if(listing.seller_id&&listing.seller_nickname)nickById[listing.seller_id]=listing.seller_nickname;}
 try{const ids=[...new Set(msgs.map(m=>m.sender_id).filter(Boolean))];if(ids.length){const pd=await marketAdminApi("GET",null,"presence",{user_ids:ids.join(",")});for(const profile of pd.presence||[])if(profile.seller_nickname)nickById[profile.user_id]=profile.seller_nickname;}}catch(_){/* nickname lookup is optional; chat itself still loads */}
 feed.innerHTML=msgs.map(m=>{let author=m.sender_id===marketAdminUserId?"Администратор":(m.sender_nickname||m.nickname||m.sender_name||m.profile?.nickname||m.sender?.nickname||nickById[m.sender_id]||((m.sender_id===o.buyer_id)?"Покупатель":(m.sender_id===o.seller_id)?"Продавец":"Участник"));return '<div class="market-chat-msg '+(m.sender_id===marketAdminUserId?'mine ':'')+(m.message_type==='system'?'system':m.message_type==='delivery'?'delivery':'')+'"><b>'+esc(author)+'</b><div>'+esc(m.message_text||"")+'</div>'+(m.image_url?'<img src="'+esc(m.image_url)+'" alt="Вложение">':"")+'<small>'+new Date(m.created_at).toLocaleString("ru-RU",{timeZone:"Europe/Moscow",hourCycle:"h23"})+'</small></div>';}).join("")||'<div class="notice">Сообщений пока нет.</div>';
 feed.scrollTop=feed.scrollHeight;document.getElementById("marketChatInput").focus();
}
async function sendMarketplaceSupportReply(){
 if(!marketAdminCurrentDispute)return;const o=marketAdminCurrentDispute.kds_marketplace_orders||{},input=document.getElementById("marketChatInput"),message=input.value.trim();if(!message)return;
 const btn=document.getElementById("marketChatSend");if(btn.dataset.sending==="1")return;const original=btn.textContent;btn.dataset.sending="1";btn.disabled=true;btn.textContent="Отправка…";
 try{await marketAdminApi("POST",{action:"send_message",order_id:o.id||marketAdminCurrentDispute.order_id,message_text:message,client_message_id:marketClientMessageId()});input.value="";await openMarketplaceSupport(o.id||marketAdminCurrentDispute.order_id);}catch(e){alert(e.message);}finally{btn.dataset.sending="0";btn.disabled=false;btn.textContent=original||"Отправить";input.focus();}
}

function marketClientMessageId(){if(window.crypto?.randomUUID)return window.crypto.randomUUID();return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g,c=>{const r=Math.random()*16|0;return (c==='x'?r:(r&3|8)).toString(16);});}
async function sendMarketplaceSupportReply(){
 if(!marketAdminCurrentDispute)return;const o=marketAdminCurrentDispute.kds_marketplace_orders||{};const message=prompt("Сообщение покупателю и продавцу в общий чат");if(!message)return;
 try{await marketAdminApi("POST",{action:"send_message",order_id:o.id||marketAdminCurrentDispute.order_id,message_text:message,client_message_id:marketClientMessageId()});await openMarketplaceSupport(o.id||marketAdminCurrentDispute.order_id);}catch(e){alert(e.message);}
}
document.getElementById("marketplaceTab").onclick=()=>showAdminSection("marketplaceSection");document.getElementById("supportTab").onclick=()=>showAdminSection("supportSection");document.getElementById("mediaPartnersTab").onclick=()=>showAdminSection("mediaPartnersSection");
document.getElementById("reloadMarketplace").onclick=loadMarketplaceAdmin;
document.getElementById("marketplaceDisputes").addEventListener("click",async e=>{
 const chat=e.target.closest("[data-market-chat]");if(chat){try{await openMarketplaceSupport(chat.dataset.marketChat);}catch(x){alert(x.message);}return;}
 const verdict=e.target.closest("[data-market-verdict]");if(verdict){const note=prompt("Комментарий администратора (необязательно):","")||"";if(!confirm("Подтвердить решение по спору?"))return;try{await marketAdminApi("POST",{action:"resolve_dispute",order_id:verdict.dataset.marketOrder,verdict:verdict.dataset.marketVerdict,admin_note:note});alert("Решение сохранено.");await loadMarketplaceAdmin();}catch(x){alert(x.message);}}
});
document.getElementById("marketplaceOrders").addEventListener("click",async e=>{
 const chat=e.target.closest("[data-market-chat-order]");if(chat){try{await openMarketplaceSupport(chat.dataset.marketChatOrder);}catch(x){alert(x.message);}return;}
 const confirmBtn=e.target.closest("[data-market-admin-confirm]");if(confirmBtn){if(!confirm("Подтвердить выполнение заказа вручную? Средства продавца будут заморожены на 48 часов."))return;try{await marketAdminApi("POST",{action:"admin_confirm_order",order_id:confirmBtn.dataset.marketAdminConfirm});alert("Заказ подтверждён администратором.");await loadMarketplaceAdmin();}catch(x){alert(x.message);}}
});
document.getElementById("marketplaceListings").addEventListener("click",async e=>{const b=e.target.closest("[data-market-listing-status]");if(!b)return;try{await marketAdminApi("POST",{action:"admin_set_listing_status",listing_id:b.dataset.marketListing,status:b.dataset.marketListingStatus});await loadMarketplaceAdmin();}catch(x){alert(x.message);}});
document.getElementById("replyChat").onclick=()=>sendMarketplaceSupportReply();
document.getElementById("closeMarketplaceSupport").onclick=()=>document.getElementById("marketAdminChatOverlay").classList.add("hide");
document.getElementById("marketChatClose").onclick=()=>{document.getElementById("marketAdminChatOverlay").classList.add("hide");document.body.style.overflow="";};
document.getElementById("marketChatCompose").addEventListener("submit",e=>{e.preventDefault();sendMarketplaceSupportReply();});
document.getElementById("marketAdminChatOverlay").addEventListener("click",e=>{if(e.target.id==="marketAdminChatOverlay")document.getElementById("marketChatClose").click();});
document.addEventListener("keydown",e=>{if(e.key==="Escape"&&!document.getElementById("marketAdminChatOverlay").classList.contains("hide"))document.getElementById("marketChatClose").click();});
document.getElementById("marketListingFilters").addEventListener("click",e=>{const b=e.target.closest("[data-market-filter]");if(!b)return;marketListingFilter=b.dataset.marketFilter;renderMarketplaceAdmin();});
document.getElementById("marketOrderFilters").addEventListener("click",e=>{const b=e.target.closest("[data-market-order-filter]");if(!b)return;marketOrderFilter=b.dataset.marketOrderFilter;renderMarketplaceAdmin();});


// User sanctions: server-enforced block of all financial and marketplace mutations.
let sanctionSelectedUser=null;
async function loadUserAccessDetails(){
 const out=document.getElementById("sanctionUserAccessDetails");
 if(!out)return;
 if(!sanctionSelectedUser){out.textContent="Сначала найди пользователя.";return;}
 const userId=String(sanctionSelectedUser.id||sanctionSelectedUser.user_id||"");
 out.innerHTML='<div class="notice">Загрузка истории подключений…</div>';
 try{
  const d=await api("POST",{action:"get_user_access_details",user_id:userId});
  const events=d.events||[],ips=d.ip_addresses||[],devices=d.device_models||[];
  const summary='<div class="market-admin-actions"><span class="badge">IP: '+ips.length+'</span><span class="badge">Устройства: '+devices.length+'</span><span class="badge">События: '+events.length+'</span></div>';
  const ipHtml=ips.length?'<p><b>Зафиксированные IP-адреса:</b> '+ips.map(x=>'<code>'+esc(String(x))+'</code>').join(' · ')+'</p>':'<p><b>IP-адреса:</b> не зафиксированы</p>';
  const deviceHtml=devices.length?'<p><b>Модели устройств:</b> '+devices.map(x=>esc(String(x))).join(' · ')+'</p>':'<p><b>Модели устройств:</b> не зафиксированы</p>';
  const rows=events.length?'<div style="overflow-x:auto"><table class="admin-table"><thead><tr><th>IP</th><th>Устройство</th><th>Канал</th><th>Последняя активность</th><th>Входов</th></tr></thead><tbody>'+events.map(x=>'<tr><td><code>'+esc(x.ip_address||'—')+'</code></td><td>'+esc(x.device_model||'Не определено')+'</td><td>'+esc(x.channel||'—')+'</td><td>'+esc(x.last_seen_at?new Date(x.last_seen_at).toLocaleString('ru-RU',{timeZone:"Europe/Moscow",hourCycle:"h23"}):'—')+'</td><td>'+Number(x.seen_count||0)+'</td></tr>').join('')+'</tbody></table></div>':'<div class="notice">За последние 90 дней технические события для этого профиля не найдены.</div>';
  out.innerHTML=summary+ipHtml+deviceHtml+rows;
 }catch(e){out.innerHTML='<div class="notice error">Не удалось загрузить технические данные: '+esc(e.message)+'</div>';}
}

async function loadSanctionHistory(){
 const out=document.getElementById("sanctionHistory");
 if(!sanctionSelectedUser){out.textContent="Найди пользователя, чтобы увидеть историю.";return;}
 if(!Number.isSafeInteger(Number(sanctionSelectedUser.telegram_user_id))||Number(sanctionSelectedUser.telegram_user_id)<=0){out.innerHTML='<div class="notice">У этого профиля нет Telegram ID; история Telegram-санкций недоступна.</div>';return;}
 out.innerHTML='<div class="notice">Загрузка истории…</div>';
 try{
  const d=await api("POST",{action:"list_user_sanctions",telegram_user_id:sanctionSelectedUser.telegram_user_id});
  const rows=d.sanctions||[];
  out.innerHTML=rows.length?rows.map(x=>{
   const active=!x.revoked_at&&(!x.expires_at||new Date(x.expires_at).getTime()>Date.now());
   const status=active?"Активна":(x.revoked_at?"Снята":"Истекла");
   const sanctionLabels={warning:"Предупреждение",block_buying:"Запрет покупок",block_selling:"Запрет продаж",block_marketplace:"Блокировка маркетплейса",block_chat:"Блокировка чата",block_financial:"Блокировка финансовых операций",block_all_operations:"Полная блокировка операций"};
   return '<article class="market-admin-card"><h3>'+esc(sanctionLabels[x.sanction_type]||x.sanction_type||"Наказание")+' · '+esc(status)+' · '+(x.expires_at?'до '+new Date(x.expires_at).toLocaleString("ru-RU",{timeZone:"Europe/Moscow",hourCycle:"h23"}):"бессрочно")+'</h3><p>Причина: '+esc(x.reason)+'</p><p>Создано: '+new Date(x.created_at).toLocaleString("ru-RU",{timeZone:"Europe/Moscow",hourCycle:"h23"})+' · Администратор: '+esc(x.created_by_telegram_id)+'</p>'+(active?'<div class="market-admin-actions"><button class="primary" data-sanction-revoke="'+esc(x.id)+'">Снять наказание</button></div>':'')+'</article>';
  }).join(""):'<div class="notice">Наказаний нет.</div>';
 }catch(e){out.innerHTML='<div class="notice error">'+esc(e.message)+'</div>';}
}

document.getElementById("amlTab").onclick=()=>showAdminSection("amlSection");
document.getElementById("withdrawalsTab").onclick=()=>showAdminSection("withdrawalsSection");
document.getElementById("amlRefresh").onclick=loadAmlAdmin;
async function loadAmlAdmin(){
 const casesEl=document.getElementById("amlCases");
 casesEl.innerHTML='<div class="notice">Загружаю AML-кейсы…</div>';
 try{
  const [c,w]=await Promise.all([api("POST",{action:"list_aml_cases"}),api("POST",{action:"list_withdrawals"})]);
  const cases=c.cases||[],withdrawals=w.withdrawals||[];await loadAdminKadziNicknames([...cases,...withdrawals].map(x=>x.kds_users?.id||x.user_id));
  document.getElementById("amlOpenCount").textContent=cases.length;
  document.getElementById("amlWithdrawCount").textContent=withdrawals.length;
  renderAmlCases(cases);
  document.getElementById("amlUpdated").textContent="Обновлено: "+new Date().toLocaleTimeString("ru-RU",{timeZone:"Europe/Moscow",hourCycle:"h23"});
 }catch(e){
  casesEl.innerHTML='<div class="notice error">Не удалось загрузить AML-кейсы: '+esc(e.message)+'</div>';

 }
}
function renderAmlCases(rows){
 const out=document.getElementById("amlCases");
 out.innerHTML=rows.length?rows.map(c=>{
  const u=c.kds_users||{},who=adminKadziNicknames[u.id||c.user_id]||u.first_name||"Пользователь";
  const rules=(c.rule_codes||[]).map(esc).join(", ")||"Не указаны";
  const details=typeof c.details==="string"?c.details:JSON.stringify(c.details||{},null,2);
  const severity={critical:"Критический",high:"Высокий",medium:"Средний",low:"Низкий"}[c.severity]||c.severity||"—";
  return '<article class="market-admin-card"><h3>Риск '+esc(c.risk_score)+' / 100 · '+esc(severity)+'</h3><p><b>'+esc(who)+'</b> · KADZI ID: '+esc(formatAdminKadziId(u.id||c.user_id))+'</p><p>Telegram: '+esc(u.username?'@'+u.username:'—')+' · Telegram ID: '+esc(u.telegram_user_id||"—")+'</p><p>Правила: '+rules+'</p><p>Создан: '+(c.created_at?new Date(c.created_at).toLocaleString("ru-RU",{timeZone:"Europe/Moscow",hourCycle:"h23"}):"—")+'</p>'+(c.related_order_id?'<p>Связанная сделка: '+esc(c.related_order_id)+'</p>':"")+(c.related_withdrawal_id?'<p>Связанная заявка: '+esc(c.related_withdrawal_id)+'</p>':"")+'<details><summary>Подробности и метрики</summary><pre style="white-space:pre-wrap;overflow-wrap:anywhere;font-size:11px">'+esc(details)+'</pre></details><div class="market-admin-actions"><button class="good" data-aml-decision="clear" data-aml-id="'+esc(c.id)+'">Проверено — снять флаг</button><button class="warn" data-aml-decision="restrict" data-aml-id="'+esc(c.id)+'">Подтвердить риск</button></div></article>';
 }).join(""):'<div class="notice">Открытых AML-кейсов нет.</div>';
}
function renderAmlWithdrawals(rows){
 const out=document.getElementById("withdrawalsList");
 out.innerHTML=rows.length?rows.map(w=>{
  const u=w.kds_users||{},who=adminKadziNicknames[u.id||w.user_id]||u.first_name||"Пользователь";
  const statusLabels={pending:"В процессе",paid:"Успешно",rejected:"Отмена"};
  const flagged=w.risk_review_required===true;
  const canProcess=w.status==="pending";
  return '<article class="market-admin-card"><h3>'+money(w.amount_rub)+' · '+esc(statusLabels[w.status]||w.status)+'</h3><p><b>'+esc(who)+'</b> · KADZI ID: '+esc(formatAdminKadziId(u.id||w.user_id))+'</p><p>Telegram: '+esc(u.username?'@'+u.username:'—')+' · Telegram ID: '+esc(u.telegram_user_id||"—")+'</p><p>Способ: '+esc(({bank_kg:"Банк Кыргызстана · KGS",kaspi_kz:"Kaspi.kz · KZT",usdt_trc20:"USDT · TRC20",usdt_bep20:"USDT · BEP20",ltc:"Litecoin · LTC"})[w.payout_method]||w.payout_method||"—")+' · Риск на момент заявки: '+esc(w.risk_score_at_request??"—")+'</p><p>Создана: '+(w.created_at?new Date(w.created_at).toLocaleString("ru-RU",{timeZone:"Europe/Moscow",hourCycle:"h23"}):"—")+'</p>'+(flagged?'<p class="error"><b>Требуется AML-проверка. Выплата не может быть отмечена оплаченной.</b></p>':"")+(w.admin_note?'<p>Комментарий: '+esc(w.admin_note)+'</p>':"")+(canProcess?'<div class="market-admin-actions">'+(flagged?'':'<button class="good" data-withdraw-decision="paid" data-withdraw-id="'+esc(w.id)+'">Успешно</button>')+'<button class="warn" data-withdraw-decision="rejected" data-withdraw-id="'+esc(w.id)+'">Отмена</button></div>':'')+'</article>';
 }).join(""):'<div class="notice">Заявок на вывод пока нет.</div>';
}
let adminWithdrawalRows=[];let adminWithdrawalFilter="all";
async function loadAdminWithdrawals(){
 const out=document.getElementById("withdrawalsList");out.innerHTML='<div class="notice">Загружаю заявки…</div>';
 try{const w=await api("POST",{action:"list_withdrawals"});adminWithdrawalRows=w.withdrawals||[];await loadAdminKadziNicknames(adminWithdrawalRows.map(x=>x.kds_users?.id||x.user_id));
  const pending=adminWithdrawalRows.filter(x=>x.status==="pending").length;
  document.getElementById("withdrawalsTotal").textContent=adminWithdrawalRows.length;
  document.getElementById("withdrawalsPending").textContent=pending;
  document.getElementById("withdrawalsClosed").textContent=adminWithdrawalRows.length-pending;
  renderAdminWithdrawalFilter();
  document.getElementById("withdrawalsUpdated").textContent="Обновлено: "+new Date().toLocaleTimeString("ru-RU",{timeZone:"Europe/Moscow",hourCycle:"h23"});
 }catch(e){out.innerHTML='<div class="notice error">Не удалось загрузить заявки: '+esc(e.message)+'</div>';}
}
function renderAdminWithdrawalFilter(){const rows=adminWithdrawalFilter==="all"?adminWithdrawalRows:adminWithdrawalRows.filter(x=>x.status===adminWithdrawalFilter);renderAmlWithdrawals(rows);}
document.getElementById("withdrawalsRefresh").onclick=loadAdminWithdrawals;
document.getElementById("withdrawalsFilters").addEventListener("click",e=>{const b=e.target.closest("button[data-withdraw-filter]");if(!b)return;adminWithdrawalFilter=b.dataset.withdrawFilter;document.querySelectorAll("#withdrawalsFilters button").forEach(x=>x.classList.toggle("primary",x===b));renderAdminWithdrawalFilter();});

document.getElementById("amlCases").addEventListener("click",async e=>{
 const b=e.target.closest("button[data-aml-decision]");if(!b)return;
 const decision=b.dataset.amlDecision;
 const note=prompt(decision==="clear"?"Комментарий к снятию AML-флага:":"Причина подтверждения риска:");
 if(note===null)return;
 if(!confirm(decision==="clear"?"Закрыть AML-кейс как проверенный и снять ограничение на вывод, если других оснований нет?":"Подтвердить риск и сохранить ограничение на вывод?"))return;
 b.disabled=true;
 try{await api("POST",{action:"resolve_aml_case",case_id:b.dataset.amlId,decision,note});await loadAmlAdmin();}
 catch(err){alert(err.message);b.disabled=false;}
});
document.getElementById("withdrawalsList").addEventListener("click",async e=>{
 const b=e.target.closest("button[data-withdraw-decision]");if(!b)return;
 const decision=b.dataset.withdrawDecision;
 const note=prompt(decision==="paid"?"Комментарий к фактической выплате:":"Причина отмены заявки:");
 if(note===null)return;
 if(!confirm(decision==="paid"?"Подтверди, что деньги действительно переведены пользователю. Отметить заявку выплаченной?":"Отменить заявку и вернуть сумму на баланс заработка?"))return;
 b.disabled=true;
 try{await api("POST",{action:"process_withdrawal",request_id:b.dataset.withdrawId,decision,admin_note:note});await loadAdminWithdrawals();}
 catch(err){alert(err.message);b.disabled=false;}
});

async function loadLinkedAccounts(){
 const out=document.getElementById("sanctionLinkedAccounts");
 if(!sanctionSelectedUser){out.textContent="Сначала найди пользователя.";return;}
 out.innerHTML='<div class="notice">Загрузка связанных профилей…</div>';
 try{
  const d=await api("POST",{action:"list_linked_accounts",user_id:sanctionSelectedUser.id||sanctionSelectedUser.user_id,telegram_user_id:sanctionSelectedUser.telegram_user_id});
  const rows=d.linked_accounts||[];await loadAdminKadziNicknames(rows.map(x=>x.id||x.user_id));
  out.innerHTML=rows.length?rows.map(x=>'<article class="market-admin-card"><b>'+esc(adminKadziNicknames[x.id||x.user_id]||x.seller_nickname||x.first_name||"Пользователь")+'</b><p>KADZI ID: '+esc(formatAdminKadziId(x.id||x.user_id))+' · Telegram: '+esc(x.username?'@'+x.username:'—')+'</p><p>Telegram ID: '+esc(x.telegram_user_id)+'</p><p>Баланс: '+money(x.balance_rub)+' · Уже удержано: '+money(x.frozen_balance_rub)+'</p><p>Основание связи: '+esc(x.verification_note)+'</p></article>').join(""):'<div class="notice">Подтверждённых связанных профилей нет.</div>';
 }catch(e){out.innerHTML='<div class="notice error">'+esc(e.message)+'</div>';}
}
async function detectLinkedAccounts(){
 const out=document.getElementById("linkedAutoDetectResult"),btn=document.getElementById("linkedAutoDetect");
 if(!sanctionSelectedUser)return;
 btn.disabled=true;out.innerHTML='<div class="notice">KADZI проверяет подтверждённые идентификаторы…</div>';
 try{
  const d=await api("POST",{action:"detect_linked_accounts",user_id:sanctionSelectedUser.id||sanctionSelectedUser.user_id,telegram_user_id:sanctionSelectedUser.telegram_user_id});
  const rows=d.candidates||[];await loadAdminKadziNicknames(rows.map(x=>x.id||x.user_id));
  out.innerHTML=rows.length?rows.map(x=>{
   const reasons=(x.match_reasons||[]).map(esc).join(" · ");
   const strong=Number(x.strong_match_count||0),weak=Number(x.weak_match_count||0);
   const ip=!!x.ip_match,model=!!x.device_model_match;
   const confidence=strong>0?"Есть совпадение подтверждённого идентификатора":(ip&&model?"Средний технический сигнал: совпали IP и модель":ip||model?"Слабый технический сигнал: одно совпадение":weak>0?"Слабый сигнал: совпали реквизиты вывода":"Недостаточно подтверждений");
   const technical=[ip?"Совпадает IP: "+(x.matched_ip_addresses||[]).map(String).join(", "):"",model?"Совпадает модель: "+(x.matched_device_models||[]).map(String).join(", "):""].filter(Boolean).map(esc).join(" · ");
   const allReasons=[reasons,technical].filter(Boolean).join(" · ");
   return '<article class="market-admin-card"><h3>'+esc(adminKadziNicknames[x.id||x.user_id]||x.seller_nickname||x.display_name||"Пользователь")+'</h3><p>KADZI ID: <b>'+esc(x.kadzi_id||formatAdminKadziId(x.id||x.user_id))+'</b> · Telegram: '+esc(x.username?'@'+x.username:'—')+'</p><p>Telegram ID: '+esc(x.telegram_user_id)+'</p><p>Совпадения: '+(allReasons||'Не указаны')+'</p><p>'+esc(confidence)+' · '+strong+' подтверждённый(ых) идентификатор(ов) · риск-баллы: '+Number(x.risk_score||0)+'</p><p class="muted">IP и модель устройства являются техническими сигналами, а не доказательством владения аккаунтами. Автоматической привязки, блокировки или удержания денег нет.</p><div class="market-admin-actions"><button class="primary" data-auto-link-user="'+esc(x.user_id)+'" data-auto-link-reasons="'+esc(allReasons||reasons)+'">Проверить и подтвердить связь</button></div></article>';
  }).join(""):'<div class="notice">Совпадений по доступным подтверждённым идентификаторам не найдено. Если у профилей пока нет общих проверенных сигналов, система не сможет их сопоставить.</div>';
 }catch(e){out.innerHTML='<div class="notice error">Автопоиск недоступен: '+esc(e.message)+'. Проверь серверный обработчик detect_linked_accounts и миграцию V15.12.</div>';}
 finally{btn.disabled=false;}
}
document.getElementById("linkedAutoDetect").onclick=detectLinkedAccounts;
document.getElementById("linkedAutoDetectResult").addEventListener("click",async e=>{
 const b=e.target.closest("[data-auto-link-user]");if(!b||!sanctionSelectedUser)return;
 const linkedUserId=String(b.dataset.autoLinkUser||"").trim();
 if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(linkedUserId)){alert("Не удалось определить внутренний ID связанного профиля.");return;}
 const note=prompt("KADZI нашла совпадение: "+(b.dataset.autoLinkReasons||"подтверждённые идентификаторы")+". Проверь доказательства и укажи основание подтверждения связи:");
 if(note===null)return;
 if(note.trim().length<3){alert("Нужно указать основание не менее 3 символов.");return;}
 if(!confirm("Подтвердить связь профилей? Только после проверки доказательств. Это позволит учитывать связанный профиль при санкциях и удержании доступного баланса."))return;
 b.disabled=true;
 try{await api("POST",{action:"link_related_account",user_id:sanctionSelectedUser.id||sanctionSelectedUser.user_id,linked_user_id:linkedUserId,telegram_user_id:sanctionSelectedUser.telegram_user_id,verification_note:note.trim()});await loadLinkedAccounts();await detectLinkedAccounts();}
 catch(err){alert("Не удалось подтвердить связь: "+err.message);b.disabled=false;}
});
document.getElementById("linkedAccountAdd").onclick=async()=>{
 if(!sanctionSelectedUser)return;
 const lookup=document.getElementById("linkedTelegramId").value.trim();
 const note=document.getElementById("linkedVerificationNote").value.trim();
 const msg=document.getElementById("linkedAccountMessage"),btn=document.getElementById("linkedAccountAdd");
 if(!lookup){msg.textContent="Введи ник KADZI, KADZI ID, Telegram ID или @username.";return;}
 if(note.length<3){msg.textContent="Укажи проверенное основание связи.";return;}
 btn.disabled=true;msg.textContent="Ищу связанный аккаунт…";
 try{
  const found=await api("POST",{action:"search_user",query:lookup});
  const linkedUser=found.user||((found.users||[]).length===1?found.users[0]:null);
  if(!linkedUser)throw new Error("По запросу найдено несколько аккаунтов. Уточни идентификатор.");
  const linkedUserId=String(linkedUser.id||linkedUser.user_id||"").trim();
  const selectedUserId=String(sanctionSelectedUser.id||sanctionSelectedUser.user_id||"").trim();
  if(!linkedUserId||!selectedUserId)throw new Error("Не удалось определить внутренний ID профиля.");
  if(linkedUserId===selectedUserId)throw new Error("Нельзя связать профиль с самим собой.");
  const linkedTelegramLabel=linkedUser.telegram_user_id?" (TG ID "+linkedUser.telegram_user_id+")":" (без Telegram-привязки)";
  if(!confirm("Подтвердить связь KADZI-профиля "+(linkedUser.seller_nickname||linkedUser.first_name||"Пользователь")+linkedTelegramLabel+" с текущим пользователем? Добавляй только при наличии доказательств."))return;
  await api("POST",{action:"link_related_account",user_id:selectedUserId,linked_user_id:linkedUserId,telegram_user_id:sanctionSelectedUser.telegram_user_id,linked_telegram_user_id:linkedUser.telegram_user_id,verification_note:note});
  msg.textContent="Связь подтверждена и сохранена.";document.getElementById("linkedTelegramId").value="";document.getElementById("linkedVerificationNote").value="";await loadLinkedAccounts();
 }catch(e){msg.textContent="Ошибка: "+e.message;}finally{btn.disabled=false;}
};
let moderationQueueRows=[];
const moderationCategoryLabels={external_link_review:"Внешняя ссылка / контакт — ручная проверка",advertising:"Подтверждаемый признак сторонней рекламы / увода за пределы KADZI",impersonation:"Имитация администрации / поддержки",targeted_insult:"Возможное адресное оскорбление",threat:"Возможная угроза",nickname_language:"Потенциально неподходящий никнейм"};
const moderationContentLabels={nickname:"Никнейм",listing:"Объявление",chat:"Сообщение в чате"};
function moderationQueueRuleSummary(x){
 if(x.category==="external_link_review")return "Ссылка не входит в автоматически разрешённый список, содержит внешние контакты или требует проверки принадлежности. Сам сигнал не означает доказанную рекламу. Проверь адрес и содержимое вручную, затем выбери: закрыть без нарушения, оставить предупреждение или применить ограничение.";
 if(x.category==="advertising")return "Подтверждённая сторонняя реклама или сознательный перевод сделки за пределы KADZI. При подтверждении действует пункт 6.7 правил: бессрочная блокировка.";
 if(x.content_type==="nickname"&&["nickname_language","impersonation"].includes(x.category)){
  if(x.profile?.nickname_moderation_retry_used_at)return "Повторное неподходящее имя после дополнительной попытки: ник будет заменён на user_… и маркетплейс заблокирован на 7 дней.";
  if(x.profile?.nickname_moderation_retry_available)return "Дополнительная попытка уже выдана. Следующий неподходящий ник приведёт к принудительной замене и бану маркетплейса на 7 дней.";
  return "Первое нарушение никнейма: подтверждение выдаст одну дополнительную попытку смены.";
 }
 if(x.category==="targeted_insult")return "Первое подтверждённое адресное оскорбление: 24 часа. Повторное: 7 дней блокировки маркетплейса.";
 if(x.category==="threat")return "Подтверждённые угрозы: от 7 дней блокировки маркетплейса; тяжёлые случаи могут повлечь более строгую санкцию.";
 if(x.category==="impersonation")return "Подтверждённая имитация администрации или поддержки: 7 дней блокировки маркетплейса.";
 return "Сигнал требует проверки контекста. Санкция назначается только после подтверждения.";
}

async function loadModerationQueue(){
 const out=document.getElementById("moderationQueueList"),count=document.getElementById("moderationQueueCount"),btn=document.getElementById("moderationQueueRefresh");
 if(!out)return;out.innerHTML='<div class="notice">Загружаю очередь модерации…</div>';if(btn)btn.disabled=true;
 try{
  const d=await api("POST",{action:"list_moderation_queue"});moderationQueueRows=d.flags||[];
  if(count)count.textContent="Ожидают проверки: "+moderationQueueRows.length;
  out.innerHTML=moderationQueueRows.length?moderationQueueRows.map(x=>{
   const u=x.user||{},p=x.profile||{},name=p.seller_nickname||u.first_name||"Пользователь",kadzi=formatAdminKadziId(x.user_id),terms=(x.matched_terms||[]).join(" · "),summary=moderationQueueRuleSummary(x);
   const actions=x.category==="external_link_review"
    ? `<div class="market-admin-actions" style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
       <button data-mod-review="dismissed" data-mod-id="${esc(x.id)}">Не нарушение</button>
       <button data-mod-review="warned" data-mod-id="${esc(x.id)}">Оставить предупреждение</button>
       <select data-mod-sanction style="min-width:220px;max-width:100%;flex:1 1 220px">
        <option value="" selected disabled>Выбери меру</option>
        <option value="block_chat:24">Запрет чата · 1 день</option>
        <option value="block_chat:168">Запрет чата · 7 дней</option>
        <option value="block_buying:24">Запрет покупок · 1 день</option>
        <option value="block_buying:168">Запрет покупок · 7 дней</option>
        <option value="block_selling:24">Запрет продаж · 1 день</option>
        <option value="block_selling:168">Запрет продаж · 7 дней</option>
        <option value="block_marketplace:24">Блокировка маркетплейса · 1 день</option>
        <option value="block_marketplace:168">Блокировка маркетплейса · 7 дней</option>
        <option value="block_marketplace:720">Блокировка маркетплейса · 30 дней</option>
        <option value="block_financial:24">Финансовые операции · 1 день</option>
        <option value="block_financial:168">Финансовые операции · 7 дней</option>
        <option value="block_all_operations:0">Все сервисы KADZI · бессрочно</option>
       </select>
       <button class="warn" data-mod-sanction-apply="${esc(x.id)}">Применить меру</button>
      </div>`
    : `<div class="market-admin-actions"><button data-mod-review="dismissed" data-mod-id="${esc(x.id)}">Не нарушение</button><button class="warn" data-mod-review="confirmed" data-mod-id="${esc(x.id)}">Подтвердить и применить меру</button></div>`;
   return `<article class="market-admin-card" style="margin:9px 0">
    <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap"><b>${esc(moderationCategoryLabels[x.category]||x.category)}</b><span class="status">${esc(x.severity||"medium")}</span></div>
    <p>${esc(moderationContentLabels[x.content_type]||x.content_type)} · ${esc(name)} · ${esc(kadzi)} · TG ${esc(u.telegram_user_id||"—")}</p>
    <p class="muted">Обнаружено: ${new Date(x.created_at).toLocaleString("ru-RU",{timeZone:"Europe/Moscow",hourCycle:"h23"})} · ${esc(terms)}</p>
    <p class="muted" style="border-left:2px solid var(--accent,#e0a14a);padding-left:9px">${esc(summary)}</p>
    <pre style="white-space:pre-wrap;overflow-wrap:anywhere;font:inherit;background:#090d14;padding:10px;border-radius:10px">${esc(x.content_excerpt||"")}</pre>${actions}
   </article>`;
  }).join(''):'<div class="notice">Нет контента, ожидающего проверки.</div>';
 }catch(e){out.innerHTML='<div class="notice error">Не удалось загрузить очередь: '+esc(e.message)+'</div>';if(count)count.textContent="";}
 finally{if(btn)btn.disabled=false;}
}
document.getElementById("moderationQueueRefresh")?.addEventListener("click",loadModerationQueue);
document.getElementById("moderationQueueList")?.addEventListener("click",async e=>{
 const apply=e.target.closest("[data-mod-sanction-apply]");
 if(apply){
  const flagId=apply.dataset.modSanctionApply,row=moderationQueueRows.find(x=>x.id===flagId),card=apply.closest(".market-admin-card"),picker=card?.querySelector("[data-mod-sanction]"),choice=String(picker?.value||"");
  if(!row||!choice){alert("Сначала выбери меру.");return;}
  const [sanction_type,durationRaw]=choice.split(":");
  const duration_hours=Number(durationRaw);
  const label=picker.options[picker.selectedIndex]?.textContent||choice;
  const note=prompt("Укажи доказательства и основание выбранной меры:","Проверено вручную: ");
  if(note===null)return;if(note.trim().length<3){alert("Укажи основание не короче 3 символов.");return;}
  if(!confirm("Применить выбранную меру?\n\n"+label+"\n\nПользователю будет назначено это ограничение."))return;
  apply.disabled=true;
  try{
   const result=await api("POST",{action:"resolve_moderation_flag",flag_id:flagId,decision:"sanction",sanction_type,duration_hours,note});
   await loadModerationQueue();alert(result.message||"Мера применена.");
  }catch(err){alert(err.message);apply.disabled=false;}
  return;
 }
 const review=e.target.closest("[data-mod-review]");if(!review)return;
 const row=moderationQueueRows.find(x=>x.id===review.dataset.modId);if(!row)return;
 const decision=review.dataset.modReview;
 const defaultNote=decision==="warned"?"Предупреждение после ручной проверки: ":decision==="confirmed"?"Проверено вручную: ":"";
 const note=prompt(decision==="confirmed"?"Подтверди нарушение и укажи доказательства/контекст:":decision==="warned"?"Комментарий к предупреждению (без блокировки):":"Комментарий к закрытию сигнала (необязательно):",defaultNote);
 if(note===null)return;
 if((decision==="confirmed"||decision==="warned")&&note.trim().length<3){alert("Укажи основание не короче 3 символов.");return;}
 const summary=decision==="warned"?"Оставить предупреждение без блокировки и без ограничения функций.":moderationQueueRuleSummary(row);
 if(!confirm(decision==="confirmed"?"Подтвердить нарушение?\n\n"+summary+"\n\nПосле подтверждения соответствующая мера будет применена автоматически.":decision==="warned"?"Завершить проверку и оставить только предупреждение?\n\nСанкция и блокировка применяться не будут.":"Отметить сигнал как не нарушение? Санкция не будет применена."))return;
 review.disabled=true;
 try{const result=await api("POST",{action:"resolve_moderation_flag",flag_id:row.id,decision,note});await loadModerationQueue();if(decision!=="dismissed")alert(result.message||"Проверка завершена.");}
 catch(err){alert(err.message);review.disabled=false;}
});
document.getElementById("sanctionsTab").onclick=()=>{showAdminSection("sanctionsSection");loadModerationQueue();};
document.getElementById("supplierTab").onclick=()=>showAdminSection("supplierSection");
document.getElementById("KDSoxideTab").onclick=()=>showAdminSection("KDSoxideSection");
document.getElementById("sanctionUserFind").onclick=async()=>{
 const query=document.getElementById("sanctionUserSearch").value.trim(),out=document.getElementById("sanctionUserResult");
 if(!query){out.innerHTML='<span class="error">Введи ник KADZI, KADZI ID, Telegram ID или @username.</span>';return;}
 out.textContent="Поиск пользователя…";
 try{
  const d=await api("POST",{action:"search_user",query});const matches=d.users||(d.user?[d.user]:[]);
  if(!matches.length)throw new Error("USER_NOT_FOUND");
  if(matches.length>1){sanctionSelectedUser=null;out.innerHTML='<div class="muted">Найдено несколько аккаунтов. Выбери нужный:</div>'+matches.map((u,i)=>'<button type="button" data-sanction-user-index="'+i+'" style="display:block;width:100%;text-align:left;margin:6px 0"><b>'+esc(u.seller_nickname||"Никнейм не найден")+'</b><div class="muted">KADZI ID: '+esc(u.kadzi_id||formatAdminKadziId(u.id))+' · Telegram: '+esc(u.username?'@'+u.username:'—')+' · TG ID: '+esc(u.telegram_user_id||'—')+'</div></button>').join("");return;}
  await selectSanctionUser(matches[0]);
 }catch(e){sanctionSelectedUser=null;document.getElementById("sanctionControls").classList.add("hide");out.innerHTML='<span class="error">'+esc(e.message)+'</span>';document.getElementById("sanctionHistory").textContent="Пользователь не найден.";}
};
async function selectSanctionUser(user){
 sanctionSelectedUser=user;const out=document.getElementById("sanctionUserResult");await loadAdminKadziNicknames([user.id||user.user_id]);
 out.innerHTML='<article class="market-admin-card"><h3>'+esc(adminKadziNicknames[user.id||user.user_id]||user.seller_nickname||"Никнейм не найден")+'</h3><p>KADZI ID: '+esc(user.kadzi_id||formatAdminKadziId(user.id||user.user_id))+' · Telegram: '+esc(user.username?'@'+user.username:'—')+'</p><p>Telegram ID: '+esc(user.telegram_user_id)+'</p><p>Баланс: '+money(user.balance_rub)+' · Заморожено: '+money(user.frozen_balance_rub||0)+'</p></article>';
 document.getElementById("sanctionControls").classList.remove("hide");document.getElementById("sanctionMsg").textContent="";document.getElementById("sanctionViolation").value="";document.getElementById("sanctionType").disabled=false;document.getElementById("sanctionDuration").disabled=false;document.getElementById("sanctionApply").disabled=false;document.getElementById("holdLinkedWrap").style.display="none";await Promise.all([loadSanctionHistory(),loadLinkedAccounts(),loadUserAccessDetails()]);
}
document.getElementById("sanctionUserResult").addEventListener("click",async e=>{const b=e.target.closest("[data-sanction-user-index]");if(!b)return;try{const input=document.getElementById("sanctionUserSearch").value.trim();const d=await api("POST",{action:"search_user",query:input});const users=d.users||(d.user?[d.user]:[]);const user=users[Number(b.dataset.sanctionUserIndex)];if(user)await selectSanctionUser(user);}catch(err){document.getElementById("sanctionUserResult").innerHTML='<span class="error">'+esc(err.message)+'</span>';}});
// Violation presets: recommendation is automatic, administrator retains final control.
const sanctionViolationPresets={
 fraud:{label:"Мошенничество / обман покупателя",type:"block_all_operations",hours:0,holdLinked:true,summary:"Бессрочная полная блокировка операций: магазин, маркетплейс, оплата и вывод средств. Доступные средства на подтверждённых связанных профилях временно удерживаются до проверки."},
 account_recovery:{label:"Восстановление ранее проданного игрового аккаунта",type:"block_all_operations",hours:0,holdLinked:true,summary:"Бессрочная полная блокировка операций. При подтверждённой связи профилей временно удержать доступные средства на связанных аккаунтах."},
 no_delivery:{label:"Не выдал оплаченный товар",noPenalty:true,summary:"Без наказания. Рассмотреть заказ через спор и при наличии оснований оформить возврат. Если выявлено отдельное мошенничество, выбери именно это нарушение."},
 fake_delivery:{label:"Подмена товара / ложное подтверждение передачи",type:"block_marketplace",hours:168,summary:"Блокировка маркетплейса на 7 дней. При доказанном умышленном мошенничестве выбери «Мошенничество»."},
 targeted_insults:{label:"Адресное оскорбление пользователя",type:"block_marketplace",hours:24,summary:"Первое подтверждённое адресное оскорбление — блокировка маркетплейса на 24 часа. Повторное нарушение через очередь модерации автоматически приводит к блокировке на 7 дней. Мат без адресного оскорбления не наказывается."},
 profanity_only:{label:"Мат без адресного оскорбления",noPenalty:true,summary:"Без наказания. Нецензурная лексика сама по себе не является нарушением."},
 inappropriate_nickname:{label:"Неподходящий никнейм",noPenalty:true,summary:"Первое подтверждённое нарушение — одна дополнительная попытка сменить ник. Если после неё ник снова нарушает правила, он автоматически заменяется на user_… и маркетплейс блокируется на 7 дней."},
 advertising_spam:{label:"Сторонняя реклама / спам",type:"block_all_operations",hours:0,summary:"Бессрочная полная блокировка аккаунта во всех сервисах KADZI STORE за подтверждённую стороннюю рекламу или попытку увести пользователя на внешнюю сделку."},
 impersonation:{label:"Выдача себя за администрацию / поддержку",type:"block_marketplace",hours:168,summary:"Блокировка маркетплейса на 7 дней после ручного подтверждения имитации официального аккаунта."},
 severe_threats:{label:"Серьёзные угрозы / запугивание / травля",type:"block_marketplace",hours:168,summary:"Блокировка маркетплейса минимум на 7 дней. За особо серьёзные или повторные угрозы возможна более строгая мера."},
 ban_evasion:{label:"Обход блокировки через другой аккаунт",type:"block_all_operations",hours:0,summary:"Полная блокировка операций бессрочно после подтверждения связи аккаунтов."},
 prohibited_goods:{label:"Продажа запрещённого товара",type:"block_selling",hours:168,summary:"Запрет продаж на 7 дней."},
 spam_listing:{label:"Спам или вводящее в заблуждение объявление",type:"block_selling",hours:24,summary:"Запрет продаж на 24 часа."},
 other:{label:"Другое нарушение",type:"warning",hours:0,summary:"Рекомендуется предупреждение. Администратор может вручную выбрать другую меру."}
};
const sanctionViolationSelect=document.getElementById("sanctionViolation");
const sanctionRecommendation=document.getElementById("sanctionRecommendation");
const sanctionDurationSelect=document.getElementById("sanctionDuration");
const sanctionReasonInput=document.getElementById("sanctionReason");
function syncLinkedHoldOption(){
 const p=sanctionViolationPresets[sanctionViolationSelect.value];
 const eligible=!!p?.holdLinked && document.getElementById("sanctionType").value==="block_all_operations" && Number(sanctionDurationSelect.value)===0;
 document.getElementById("holdLinkedWrap").style.display=eligible?"flex":"none";
 if(!eligible)document.getElementById("holdLinkedAccounts").checked=false;
}
document.getElementById("sanctionType").addEventListener("change",syncLinkedHoldOption);
sanctionDurationSelect.addEventListener("change",syncLinkedHoldOption);
sanctionViolationSelect.addEventListener("change",()=>{
 const p=sanctionViolationPresets[sanctionViolationSelect.value];
 const typeSelect=document.getElementById("sanctionType"),durationSelect=sanctionDurationSelect;
 const applyButton=document.getElementById("sanctionApply"),holdWrap=document.getElementById("holdLinkedWrap");
 if(!p){typeSelect.disabled=false;durationSelect.disabled=false;applyButton.disabled=false;holdWrap.style.display="none";sanctionRecommendation.textContent="После выбора нарушения здесь появится рекомендуемое наказание.";return;}
 if(p.noPenalty){
  typeSelect.disabled=true;durationSelect.disabled=true;applyButton.disabled=true;holdWrap.style.display="none";
  sanctionRecommendation.textContent=p.summary||"Без наказания. Для подтверждённого отдельного нарушения выбери соответствующий пункт.";
  sanctionReasonInput.value=p.label;
  document.getElementById("sanctionMsg").textContent="По этому нарушению санкция не применяется.";
  return;
 }
 typeSelect.disabled=false;durationSelect.disabled=false;applyButton.disabled=false;
 typeSelect.value=p.type;durationSelect.value=String(p.hours);
 document.getElementById("holdLinkedAccounts").checked=!!p.holdLinked;
 syncLinkedHoldOption();
 sanctionRecommendation.textContent="Рекомендация KADZI: "+p.summary+" Тип и срок можно изменить вручную.";
 if(!sanctionReasonInput.value.trim()||Object.values(sanctionViolationPresets).some(x=>sanctionReasonInput.value===x.label))sanctionReasonInput.value=p.label;
 document.getElementById("sanctionMsg").textContent="";
});
document.getElementById("sanctionApply").onclick=async()=>{
 if(!sanctionSelectedUser)return;
 const violation=document.getElementById("sanctionViolation").value,p=sanctionViolationPresets[violation];
 const reason=document.getElementById("sanctionReason").value.trim(),duration_hours=Number(document.getElementById("sanctionDuration").value),sanction_type=document.getElementById("sanctionType").value,msg=document.getElementById("sanctionMsg"),btn=document.getElementById("sanctionApply");
 if(!violation){msg.textContent="Сначала выбери нарушение.";return;}
 if(p?.noPenalty){msg.textContent=p.summary||"По выбранному пункту санкция не применяется.";return;}
 if(reason.length<3){msg.textContent="Укажи причину не короче 3 символов.";return;}
 const typeLabels={warning:"Предупреждение",block_buying:"Запрет покупок",block_selling:"Запрет продаж",block_marketplace:"Блокировка маркетплейса",block_chat:"Блокировка чата",block_financial:"Блокировка финансовых операций",block_all_operations:"Полная блокировка операций"},term=duration_hours===0?"бессрочно":duration_hours===1?"на 1 час":duration_hours===24?"на 24 часа":duration_hours===72?"на 3 дня":duration_hours===168?"на 7 дней":"на 30 дней";
 const holdLinked=!!document.getElementById("holdLinkedAccounts")?.checked && !!p?.holdLinked && sanction_type==="block_all_operations" && duration_hours===0;
 const confirmText="Нарушение: "+(p?.label||"Другое нарушение")+"\\nНаказание: "+typeLabels[sanction_type]+"\\nСрок: "+term+"\\nПользователь: "+sanctionSelectedUser.telegram_user_id+(holdLinked?"\\nТакже удержать доступный баланс на подтверждённых связанных профилях.":"")+"\\n\\nПодтвердить применение?";
 if(!confirm(confirmText))return;
 btn.disabled=true;msg.textContent="Применяю наказание…";
 try{
  const result=await api("POST",{action:"set_user_sanction",telegram_user_id:sanctionSelectedUser.telegram_user_id,reason,duration_hours,sanction_type,hold_linked_accounts:holdLinked});
  const holds=result.linked_holds||[];
  msg.textContent="Наказание применено."+ (holds.length?" Удержание создано на "+holds.length+" связанных профилях.":"");
  document.getElementById("sanctionReason").value="";document.getElementById("sanctionViolation").value="";
  document.getElementById("sanctionRecommendation").textContent="После выбора нарушения здесь появится рекомендуемое наказание.";
  document.getElementById("sanctionType").disabled=false;document.getElementById("sanctionDuration").disabled=false;document.getElementById("holdLinkedWrap").style.display="none";
  await Promise.all([loadSanctionHistory(),loadLinkedAccounts()]);
 }catch(e){msg.textContent="Ошибка: "+e.message;}finally{btn.disabled=false;}
};

document.getElementById("sanctionHistory").addEventListener("click",async e=>{
 const b=e.target.closest("[data-sanction-revoke]");if(!b)return;
 if(!confirm("Снять это наказание и освободить удержания связанных профилей, созданные именно по этой санкции?"))return;
 b.disabled=true;try{await api("POST",{action:"revoke_user_sanction",sanction_id:b.dataset.sanctionRevoke});await loadSanctionHistory();}catch(x){alert(x.message);b.disabled=false;}
});





(function(){
 const sectionIds=['ordersSection','productsSection','announcementsSection','gamesSection','analyticsSection','auditSection','marketplaceSection','supportSection','mediaPartnersSection','amlSection','withdrawalsSection','sanctionsSection','supplierSection','KDSoxideSection'];
 const tabIds=['ordersTab','productsTab','announcementsTab','gamesTab','analyticsTab','auditTab','marketplaceTab','supportTab','mediaPartnersTab','amlTab','withdrawalsTab','sanctionsTab','supplierTab','KDSoxideTab'];
 const labels={ordersSection:'Заказы',productsSection:'Товары',inventorySection:'Склад',announcementsSection:'Объявления',gamesSection:'Игры',analyticsSection:'Аналитика',auditSection:'Журнал',marketplaceSection:'Маркетплейс',amlSection:'AML',withdrawalsSection:'Выводы',sanctionsSection:'Наказания',supplierSection:'KDSbot',KDSoxideSection:'KDSoxide',mediaPartnersSection:'Партнёрская программа',supportSection:'Поддержка'};
 const fallback={ordersSection:['Статистика','Поиск заказов','Отзывы и оценки магазина','Баланс пользователей','Пользователи','История операций','Фильтр заказов','Статус загрузки','Список заказов'],productsSection:['Управление товарами','Редактор товара','Категории','Массовое управление','Список товаров'],inventorySection:['Управление складом','Список товаров и остатков'],announcementsSection:['Объявления','Редактор объявления','Список объявлений','История рассылок'],analyticsSection:['Параметры аналитики','Общие показатели','Маркетплейс — аналитика','Продажи и прибыль','Проверки','Продажи по товарам','Продажи по играм','Последние заказы'],gamesSection:['Игры каталога','Редактор игры','Список игр'],auditSection:['Журнал действий','Список записей'],marketplaceSection:['Обзор маркетплейса','Споры','Объявления','Аналитика','Сделки','Управление отзывами','Чат по заказу'],amlSection:['Центр AML-проверок'],withdrawalsSection:['Управление выводами средств','Фильтр заявок','Список заявок'],sanctionsSection:['Наказания пользователей','История наказаний'],supplierSection:['KDSbot API','Привязать тариф к товару поставщика','Активные привязки'],KDSoxideSection:['KDSoxide API','Привязать тариф к товару KDSoxide','Активные привязки'],mediaPartnersSection:['Медиа-партнёрство','Добавить партнёра','Партнёры','Проверки охватов']};
 function getTitle(el,section,index){if(section==='ordersSection'){if(el.id==='orders')return 'Список заказов';if(el.id==='filters')return 'Фильтр заказов';if(el.id==='updated')return 'Статус загрузки';if(el.classList.contains('stats'))return 'Статистика';if(el.id==='orderSearchPanel')return 'Поиск заказов';if(el.id==='adminUsersPanel')return 'Пользователи';if(el.id==='adminWalletHistoryPanel')return 'История операций';if(el.classList.contains('order'))return 'Баланс пользователей';}const title=el.querySelector('.number,h1,h2,h3,h4,label');let text=title?.textContent?.trim().replace(/\s+/g,' ');if(!text){text=(fallback[section]||[])[index]||('Подраздел '+(index+1));}return text.slice(0,58);}
 function buildNav(section){const host=document.getElementById(section);if(!host)return;let nav=host.querySelector(':scope > .admin-subnav');if(!nav){nav=document.createElement('div');nav.className='admin-subnav';nav.innerHTML='<div class="admin-subnav-head"><div class="admin-subnav-title">ПОДРАЗДЕЛЫ · '+labels[section]+'</div><button type="button" class="admin-subnav-back">← К разделам</button></div><div class="admin-subnav-buttons"></div>';host.insertBefore(nav,host.firstChild);nav.querySelector('.admin-subnav-back').addEventListener('click',()=>{sectionIds.forEach(id=>document.getElementById(id)?.classList.add('hide'));tabIds.forEach(id=>document.getElementById(id)?.classList.remove('primary'));document.body.classList.remove('admin-subnav-active');});}
 nav=host.querySelector(':scope > .admin-subnav');const buttons=nav.querySelector('.admin-subnav-buttons');
 const eligible=Array.from(host.children).filter(el=>{if(el===nav||el.classList.contains('hide')||el.classList.contains('admin-subnav')||el.hasAttribute('data-admin-subnav-skip'))return false;if(el.id==='updated'||el.classList.contains('refresh'))return false;return el.classList.contains('panel')||el.classList.contains('stats')||el.classList.contains('filters')||el.id==='orders'||(section==='ordersSection'&&el.tagName==='SECTION'&&el.classList.contains('order'));});
 eligible.forEach(el=>el.classList.add('admin-subsection-hidden'));
 if(!buttons.dataset.ready){buttons.dataset.ready='1';}
 buttons.innerHTML='';eligible.forEach((el,i)=>{const b=document.createElement('button');b.type='button';b.textContent=getTitle(el,section,i);b.title=b.textContent;b.addEventListener('click',()=>select(el,b,eligible,buttons));buttons.appendChild(b);});
 if(eligible.length)select(eligible[0],buttons.firstElementChild,eligible,buttons);
 }
 function select(el,button,eligible,buttons){eligible.forEach(x=>x.classList.add('admin-subsection-hidden'));el.classList.remove('admin-subsection-hidden');Array.from(buttons.children).forEach(b=>b.classList.remove('active'));button.classList.add('active');el.scrollIntoView({behavior:'smooth',block:'start'});}
 const originalShow=window.showAdminSection;
 window.showAdminSection=function(which){if(typeof originalShow==='function')originalShow(which);sectionIds.forEach(id=>{const sec=document.getElementById(id);if(sec&&id!==which)sec.classList.add('hide');});document.body.classList.add('admin-subnav-active');buildNav(which);};
 tabIds.forEach((id,i)=>{const tab=document.getElementById(id);if(tab)tab.onclick=()=>window.showAdminSection(sectionIds[i]);});
 // Rebuild the initial Orders navigation without triggering a second data load.
 bindSupportAdmin();
 if(!document.getElementById('ordersSection').classList.contains('hide'))buildNav('ordersSection');
 const adminRouteMap={orders:'ordersSection',products:'productsSection',inventory:'inventorySection',announcements:'announcementsSection',games:'gamesSection',analytics:'analyticsSection',audit:'auditSection',marketplace:'marketplaceSection',support:'supportSection',media:'mediaPartnersSection',aml:'amlSection',withdrawals:'withdrawalsSection',sanctions:'sanctionsSection',supplier:'supplierSection',oxide:'KDSoxideSection'};
 const adminRouteSlug=Object.fromEntries(Object.entries(adminRouteMap).map(([slug,id])=>[id,slug]));
 let adminRouteApplying=false;
 const baseShowAdminSection=window.showAdminSection;
 window.showAdminSection=function(which){baseShowAdminSection(which);if(!adminRouteApplying){const slug=adminRouteSlug[which]||'orders';const target='/admin/'+slug;if(location.pathname!==target)history.pushState({kdsAdmin:true},'',target);}};
 function applyAdminRoute(){const slug=location.pathname.split('/').filter(Boolean)[1]||'orders';const section=adminRouteMap[slug]||'ordersSection';adminRouteApplying=true;try{window.showAdminSection(section);}finally{adminRouteApplying=false;}}
 window.addEventListener('popstate',applyAdminRoute);
 if(location.pathname==='/admin'||location.pathname.startsWith('/admin/'))applyAdminRoute();
})();
