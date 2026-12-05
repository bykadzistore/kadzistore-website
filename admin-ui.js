(()=>{
 const groups=[
  {id:'orders',label:'Заказы',items:[['ordersSection','Заказы']]},
  {id:'shop',label:'Магазин',items:[['productsSection','Товары'],['gamesSection','Игры и категории'],['supplierSection','KDSbot'],['KDSoxideSection','KDSoxide']]},
  {id:'news',label:'Новости',items:[['announcementsSection','Объявления на главной']]},
  {id:'market',label:'Маркет',items:[['marketplaceSection','Маркетплейс'],['mediaPartnersSection','Медиа-партнёры']]},
  {id:'support',label:'Поддержка',items:[['supportSection','Обращения пользователей']]},
  {id:'users',label:'Пользователи',items:[['sanctionsSection','Связанные аккаунты и модерация']]},
  {id:'finance',label:'Финансы',items:[['withdrawalsSection','Выводы'],['amlSection','AML-проверки']]},
  {id:'reports',label:'Отчёты',items:[['analyticsSection','Аналитика'],['auditSection','Журнал действий']]}
 ];
 const main=document.getElementById('adminMainNav'),sub=document.getElementById('adminSectionNav');
 const legacy=document.getElementById('legacyAdminTabs');
 if(!main||!sub)return;
 let currentGroup='orders';
 function activateSection(section){
   const group=groups.find(g=>g.items.some(x=>x[0]===section))||groups[0];currentGroup=group.id;
   main.querySelectorAll('button').forEach(b=>b.classList.toggle('active',b.dataset.group===currentGroup));
   sub.innerHTML=group.items.map(([id,label])=>`<button type="button" data-section="${id}" class="${id===section?'active':''}">${label}</button>`).join('');
   sub.querySelectorAll('button').forEach(b=>b.addEventListener('click',()=>window.showAdminSection(b.dataset.section)));
 }
 main.innerHTML=groups.map(g=>`<button type="button" data-group="${g.id}" class="${g.id===currentGroup?'active':''}">${g.label}</button>`).join('');
 main.querySelectorAll('button').forEach(b=>b.addEventListener('click',()=>{
   const g=groups.find(x=>x.id===b.dataset.group);if(!g)return;activateSection(g.items[0][0]);window.showAdminSection(g.items[0][0]);
 }));
 if(legacy)legacy.hidden=true;
 const original=window.showAdminSection;
 if(typeof original==='function'){
   window.showAdminSection=function(section){original(section);activateSection(section);};
 }
 activateSection('ordersSection');
})();