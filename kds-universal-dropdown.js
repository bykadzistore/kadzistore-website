/* KADZI universal searchable dropdowns — native selects keep their original values/events. */
(()=>{
  'use strict';
  const SELECTOR='select:not([multiple]):not([size]):not([data-native-dropdown="false"])';
  const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const css=`
  .kds-native-dropdown{position:relative;display:block;width:100%;min-width:0;margin:0}
  .kds-native-dropdown>select{position:absolute!important;width:1px!important;height:1px!important;min-height:1px!important;padding:0!important;margin:0!important;opacity:0!important;pointer-events:none!important;clip:rect(0 0 0 0)!important;clip-path:inset(50%)!important;overflow:hidden!important}
  .kds-native-dropdown-trigger{width:100%;min-height:46px;display:flex;align-items:center;justify-content:space-between;gap:12px;padding:11px 14px;border:1px solid rgba(255,83,112,.36);border-radius:13px;background:linear-gradient(115deg,#171216,#101116 68%,#211116);color:#f8f8fa;font:inherit;font-size:13px;font-weight:750;text-align:left;box-shadow:inset 0 1px rgba(255,255,255,.04);transition:border-color .18s,box-shadow .18s;cursor:pointer}
  .kds-native-dropdown-trigger:after{content:'⌄';color:#ff718c;font-size:19px;line-height:1;flex:none}
  .kds-native-dropdown-trigger[aria-expanded=true]{border-color:#ff718c;box-shadow:0 0 0 3px rgba(255,91,119,.12)}
  .kds-native-dropdown-trigger:disabled{opacity:.5;cursor:not-allowed}
  .kds-native-dropdown-panel{position:absolute;z-index:9999;left:0;right:0;top:calc(100% + 7px);padding:6px;border:1px solid rgba(255,91,112,.34);border-radius:14px;background:linear-gradient(145deg,rgba(23,18,22,.99),rgba(13,15,20,.99) 75%,rgba(33,17,22,.99));box-shadow:0 16px 36px rgba(0,0,0,.52);backdrop-filter:blur(18px);max-height:min(340px,55vh);overflow:auto;overscroll-behavior:contain}
  .kds-native-dropdown-panel[hidden]{display:none!important}
  .kds-native-dropdown-search{position:sticky;top:0;z-index:1;width:100%;box-sizing:border-box;margin:0 0 6px;padding:10px 11px;border:1px solid rgba(255,255,255,.12);border-radius:10px;background:#0d1017;color:#fff;font:inherit;font-size:13px;outline:none}
  .kds-native-dropdown-option{width:100%;display:flex;align-items:center;justify-content:space-between;gap:12px;padding:10px 11px;border:0;border-radius:9px;background:transparent;color:#f1f2f6;text-align:left;font:inherit;font-size:13px;cursor:pointer}
  .kds-native-dropdown-option+.kds-native-dropdown-option{border-top:1px solid rgba(255,255,255,.045)}
  .kds-native-dropdown-option:hover,.kds-native-dropdown-option[aria-selected=true]{background:linear-gradient(100deg,rgba(255,76,105,.17),rgba(255,76,105,.035));color:#fff}
  .kds-native-dropdown-option[disabled]{opacity:.38;cursor:not-allowed}
  .kds-native-dropdown-option[aria-selected=true]:after{content:'✓';color:#ff718c;font-weight:800}
  .kds-native-dropdown-empty{padding:13px;color:#a8aab3;text-align:center;font-size:12px}
  .kds-native-dropdown-group{padding:9px 10px 5px;color:#ff8ba0;font-size:10px;font-weight:800;text-transform:uppercase;letter-spacing:.06em}
  `;
  const style=document.createElement('style');style.id='kdsUniversalDropdownStyles';style.textContent=css;document.head.appendChild(style);
  let opened=null;
  function close(){if(!opened)return;opened.panel.hidden=true;opened.button.setAttribute('aria-expanded','false');opened=null;}
  function optionsMarkup(select,query=''){
    const q=query.trim().toLocaleLowerCase();let html='',count=0,lastGroup='';
    [...select.options].forEach((o,i)=>{
      if(o.hidden)return;const group=o.parentElement?.tagName==='OPTGROUP'?o.parentElement.label:'';
      const label=o.textContent.trim();if(q&&!label.toLocaleLowerCase().includes(q)&&!(group||'').toLocaleLowerCase().includes(q))return;
      if(group&&group!==lastGroup){html+=`<div class="kds-native-dropdown-group">${esc(group)}</div>`;lastGroup=group;}
      html+=`<button type="button" class="kds-native-dropdown-option" role="option" data-option-index="${i}" aria-selected="${o.selected?'true':'false'}" ${o.disabled?'disabled':''}>${esc(label||o.value)}</button>`;count++;
    });return count?html:'<div class="kds-native-dropdown-empty">Ничего не найдено</div>';
  }
  function refresh(select){const wrap=select.closest('.kds-native-dropdown');if(!wrap)return;const button=wrap.querySelector('.kds-native-dropdown-trigger'),label=button?.querySelector('span');if(label)label.textContent=select.selectedOptions?.[0]?.textContent?.trim()||'Выбрать';if(button)button.disabled=select.disabled;const panel=wrap.querySelector('.kds-native-dropdown-panel');if(panel){const search=panel.querySelector('input');panel.querySelector('.kds-native-dropdown-options').innerHTML=optionsMarkup(select,search?.value||'');}}
  function enhance(select){
    if(select.dataset.kdsDropdownReady==='1'||select.multiple||select.size>1||select.hidden||select.closest('[hidden]')||select.getAttribute('aria-hidden')==='true'||select.style.display==='none'||select.closest('.kds-local-network-select,.kds-sbp-bank-picker'))return;
    if(select.closest('[data-no-universal-dropdown]'))return;
    select.dataset.kdsDropdownReady='1';const wrap=document.createElement('div');wrap.className='kds-native-dropdown';select.parentNode.insertBefore(wrap,select);wrap.appendChild(select);
    const button=document.createElement('button');button.type='button';button.className='kds-native-dropdown-trigger';button.setAttribute('aria-haspopup','listbox');button.setAttribute('aria-expanded','false');button.innerHTML='<span></span>';wrap.appendChild(button);
    const panel=document.createElement('div');panel.className='kds-native-dropdown-panel';panel.hidden=true;panel.setAttribute('role','listbox');
    const searchable=select.options.length>7||select.dataset.searchable==='true';
    if(searchable){const search=document.createElement('input');search.type='search';search.className='kds-native-dropdown-search';search.placeholder='Поиск…';search.setAttribute('aria-label','Поиск вариантов');panel.appendChild(search);search.addEventListener('input',()=>{panel.querySelector('.kds-native-dropdown-options').innerHTML=optionsMarkup(select,search.value);});}
    const list=document.createElement('div');list.className='kds-native-dropdown-options';list.innerHTML=optionsMarkup(select);panel.appendChild(list);wrap.appendChild(panel);
    button.addEventListener('click',()=>{if(button.disabled)return;if(opened?.wrap===wrap){close();return;}close();panel.hidden=false;button.setAttribute('aria-expanded','true');opened={wrap,panel,button};const search=panel.querySelector('input');if(search){search.value='';search.dispatchEvent(new Event('input'));search.focus();}});
    panel.addEventListener('click',e=>{const item=e.target.closest('[data-option-index]');if(!item||item.disabled)return;const option=select.options[Number(item.dataset.optionIndex)];if(!option||option.disabled)return;select.value=option.value;select.dispatchEvent(new Event('input',{bubbles:true}));select.dispatchEvent(new Event('change',{bubbles:true}));refresh(select);close();button.focus();});
    select.addEventListener('change',()=>refresh(select));
    new MutationObserver(()=>refresh(select)).observe(select,{childList:true,subtree:true,attributes:true,attributeFilter:['disabled','label','value']});
    refresh(select);
  }
  function scan(root=document){if(root.matches?.(SELECTOR))enhance(root);root.querySelectorAll?.(SELECTOR).forEach(enhance);}
  document.addEventListener('click',e=>{if(opened&&!opened.wrap.contains(e.target))close();});
  document.addEventListener('keydown',e=>{if(e.key==='Escape')close();});
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>scan());else scan();
  new MutationObserver(records=>records.forEach(r=>r.addedNodes.forEach(n=>{if(n.nodeType===1)scan(n);}))).observe(document.documentElement,{childList:true,subtree:true});
  window.kdsRefreshUniversalDropdowns=()=>document.querySelectorAll('select[data-kds-dropdown-ready="1"]').forEach(refresh);
})();
