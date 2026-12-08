(function(){
'use strict';
const KEY='kds_interface_language_v1';
const DICT={"Тематика":"Topic","Минимальный заказ":"Minimum order","Количество подписчиков":"Subscriber count","подписчиков":"subscribers","Ключи":"Keys",'Ключи':'Keys',
'Открыть магазин ↗':'Open store ↗','Выбирай. Покупай.':'Choose. Buy.','Получай больше.':'Get more.',
'Игровые товары и цифровые продукты. Актуальные товары, описания и тарифы загружаются напрямую из каталога KADZI STORE.':'Gaming goods and digital products. Current products, descriptions, and plans are loaded directly from the KADZI STORE catalog.',
'активных товаров':'active products','доступных тарифов':'available plans','КАТАЛОГ':'CATALOG','Найди свой товар':'Find your product',
'Загрузка каталога…':'Loading catalog…','Загружаем товары и тарифы…':'Loading products and plans…','Все игры':'All games',
'Поиск по названию товара…':'Search products by name…','Оформление заказа:':'Checkout:',
'пока доступно в Telegram-магазине. Нажми «Оформить в Telegram» в карточке товара. Веб-авторизация, личный кабинет и оплата на сайте будут подключены отдельным этапом.':'Checkout is currently available in the Telegram store. Click “Order in Telegram” on a product card. Website sign-in, the account dashboard, and website payments will be added in a separate phase.',
'Маркетплейс KADZI STORE':'KADZI STORE Marketplace','Перейти в Telegram ↗':'Open Telegram ↗','Поддержка':'Support',
'© 2026 KADZI STORE · Цифровой маркет':'© 2026 KADZI STORE · Digital marketplace','Товар':'Product',
'Не удалось загрузить данные':'Could not load data','Ошибка загрузки каталога':'Catalog loading error',
'Обнови страницу или напиши в поддержку':'Refresh the page or contact support','Обнови страницу':'Refresh the page',
'Ничего не найдено. Измени поиск или категорию.':'No results found. Change your search or category.',
'Цена уточняется':'Price to be confirmed','Доступные тарифы':'Available plans','Тариф':'Plan',
'Тарифы уточняются.':'Plans to be confirmed.','Описание скоро появится.':'Description coming soon.',
'Подробнее':'Learn more','Открыть в основном магазине ↗':'Open in the main store ↗',
'ИНСТРУКЦИЯ НЕ ДОБАВЛЕНА':'INSTRUCTIONS NOT ADDED',
'Товар ожидает обновления. Покупка временно недоступна.':'This product is awaiting an update. Purchases are temporarily unavailable.',
'На товаре ведутся технические работы. Покупка временно недоступна.':'This product is under maintenance. Purchases are temporarily unavailable.',
'К товару ещё не добавлена инструкция. Покупка временно недоступна.':'Instructions have not been added for this product yet. Purchases are temporarily unavailable.',
'Вход — KADZI STORE':'Sign in — KADZI STORE','Проверяем авторизацию Telegram…':'Verifying Telegram sign-in…',
'Вход выполнен. Открываем KADZI STORE…':'Signed in. Opening KADZI STORE…',
'В ссылке входа не хватает параметров. Начни вход заново.':'The sign-in link is missing required parameters. Please start sign-in again.',
'Не удалось завершить вход.':'Could not complete sign-in.','Ошибка авторизации.':'Authentication error.',
'Вернуться на сайт':'Return to website','Telegram отменил или отклонил вход:':'Telegram cancelled or declined the sign-in:',
'EN':'EN','RU':'RU'
};
let language='ru';
try{const saved=localStorage.getItem(KEY);if(saved==='ru'||saved==='en')language=saved;else{const langs=navigator.languages?.length?navigator.languages:[navigator.language||'ru'];language=langs.some(x=>String(x).toLowerCase()==='en'||String(x).toLowerCase().startsWith('en-'))?'en':'ru';}}catch(_){language='ru';}
const textState=new WeakMap(),attrState=new WeakMap();
function tr(value){const s=String(value??''),t=s.trim();if(language!=='en'||!t)return s;let out=DICT[t];if(!out){const patterns=[
[/^Показано (\\d+) из (\\d+) товаров$/u,(_,a,b)=>`Showing ${a} of ${b} products`],
[/^от (.+)$/u,(_,p)=>`from ${p}`],
[/^Telegram отменил или отклонил вход: (.+)$/u,(_,reason)=>`Telegram cancelled or declined the sign-in: ${reason}`],
[/^Обнови страницу или напиши в поддержку ([^.]*)\\.$/u,(_,tail)=>`Refresh the page or contact support ${tail}.`],
[/^Не удалось загрузить данные$/u,()=>`Could not load data`]
];for(const [re,fn] of patterns){const m=t.match(re);if(m){out=fn(...m);break;}}}if(!out)return s;return s.replace(t,out);}
function translateNode(node){
 if(node.nodeType===Node.TEXT_NODE){if(node.parentElement?.closest('script,style,noscript,[translate="no"],[data-kds-no-translate]'))return;let st=textState.get(node);if(!st){st={source:node.nodeValue,rendered:node.nodeValue};textState.set(node,st);}else if(node.nodeValue!==st.rendered)st.source=node.nodeValue;const next=tr(st.source);if(node.nodeValue!==next){st.rendered=next;node.nodeValue=next;}else st.rendered=next;}
 else if(node.nodeType===Node.ELEMENT_NODE){if(node.matches('script,style,noscript,[translate="no"],[data-kds-no-translate]')||node.closest('[translate="no"],[data-kds-no-translate]'))return;const attrs=['placeholder','title','aria-label','aria-description'];let st=attrState.get(node);if(!st){st={};attrs.forEach(a=>{if(node.hasAttribute(a))st[a]={source:node.getAttribute(a),rendered:node.getAttribute(a)};});attrState.set(node,st);}for(const a of attrs){if(!node.hasAttribute(a)){delete st[a];continue;}if(!st[a])st[a]={source:node.getAttribute(a),rendered:node.getAttribute(a)};const cur=node.getAttribute(a);if(cur!==st[a].rendered)st[a].source=cur;const next=tr(st[a].source);if(cur!==next)node.setAttribute(a,next);st[a].rendered=next;}}
}
function walk(root){if(!root)return;const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT|NodeFilter.SHOW_ELEMENT);translateNode(root);while(walker.nextNode())translateNode(walker.currentNode);}
function apply(){document.documentElement.lang=language;walk(document.body);const btn=document.getElementById('kdsStandaloneLanguageToggle');if(btn){btn.textContent=language==='ru'?'EN':'RU';btn.title=language==='ru'?'Switch to English':'Switch to Russian';btn.setAttribute('aria-label',language==='ru'?'Switch interface to English':'Switch interface to Russian');}const titles={'Каталог — KADZI STORE':'Catalog — KADZI STORE','Вход — KADZI STORE':'Sign in — KADZI STORE'};const title=document.title;const original=document.documentElement.dataset.kdsRuTitle||title;if(!document.documentElement.dataset.kdsRuTitle)document.documentElement.dataset.kdsRuTitle=title;document.title=language==='en'?(titles[original]||original):original;document.dispatchEvent(new CustomEvent('kds:languagechange',{detail:{language}}));}
function setLanguage(next){if(next!=='ru'&&next!=='en')return;language=next;try{localStorage.setItem(KEY,next);}catch(_){}apply();}
function addToggle(){let btn=document.getElementById('kdsStandaloneLanguageToggle');if(!btn){btn=document.createElement('button');btn.type='button';btn.id='kdsStandaloneLanguageToggle';btn.className='kds-standalone-language-toggle';const header=document.querySelector('header .head');const panel=document.querySelector('.panel');if(header)header.insertBefore(btn,header.lastElementChild);else if(panel)panel.insertBefore(btn,panel.firstChild);else document.body.appendChild(btn);}if(btn.dataset.kdsLocaleToggleBound!=='1'){btn.dataset.kdsLocaleToggleBound='1';btn.addEventListener('click',()=>setLanguage(language==='ru'?'en':'ru'));}}
function start(){addToggle();apply();const observer=new MutationObserver(records=>{for(const r of records){if(r.type==='characterData')translateNode(r.target);else if(r.type==='attributes')translateNode(r.target);else r.addedNodes.forEach(n=>walk(n));}});observer.observe(document.body,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['placeholder','title','aria-label','aria-description']});window.KDS_STANDALONE_I18N={get language(){return language;},setLanguage,t:tr};}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start();
})();
