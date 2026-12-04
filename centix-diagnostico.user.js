// ==UserScript==
// @name         Centix · Iniciar diagnóstico
// @namespace    centix-diagnostico
// @version      0.3.1
// @description  Lee Centix y SmartOLT y prepara el caso en la web de soporte para su revisión.
// @match        http://38.190.100.130/admin/*
// @match        http://127.0.0.1:5173/*
// @match        https://chanocrypto0510-prog.github.io/centix-soporte/*
// @match        https://fiberdigital.smartolt.com/*
// @downloadURL  https://chanocrypto0510-prog.github.io/centix-soporte/centix-diagnostico.user.js
// @updateURL    https://chanocrypto0510-prog.github.io/centix-soporte/centix-diagnostico.user.js
// @grant        GM_setValue
// @grant        GM_getValue
// @grant        GM_deleteValue
// @grant        GM_openInTab
// @run-at       document-idle
// ==/UserScript==
(()=>{
 'use strict';
 // BEGIN TRANSFER ID
 // Correlation only: this identifier does not grant access or authenticate a user.
 function transferId(){
  if(typeof crypto!=='undefined'&&typeof crypto.getRandomValues==='function'){
   const bytes=new Uint8Array(16);crypto.getRandomValues(bytes);
   return 'capture-'+Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
  }
  return 'capture-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2)+'-'+Math.random().toString(36).slice(2);
 }
 // END TRANSFER ID
 const APP='https://chanocrypto0510-prog.github.io/centix-soporte',KEY='centix-pending-intake-v1',JOB='centix-smartolt-job-v1';
 const appURL=new URL(APP);
 const isAppPage=location.origin===appURL.origin&&location.pathname.replace(/\/$/,'')===appURL.pathname;
 if(isAppPage||location.origin==='http://127.0.0.1:5173'){
  document.documentElement.dataset.centixBridge='0.3.1';
  const emit=message=>document.dispatchEvent(new CustomEvent('centix:intake-response',{detail:JSON.stringify(message)}));
  document.addEventListener('centix:intake-request',async()=>{
   try{
    const item=await GM_getValue(KEY,null);
    if(!item){emit({status:'sin-pendiente'});return;}
    if(!Number.isFinite(item.savedAt)||Date.now()-item.savedAt>=15*60*1000||Date.now()<item.savedAt){emit({status:'caducada'});return;}
    emit({status:'ok',id:item.id||String(item.savedAt),payload:item.payload});
   }catch{emit({status:'error'});}
  });
  document.addEventListener('centix:intake-ack',async e=>{
   try{if(typeof e.detail!=='string'||e.detail.length>200)return;const ack=JSON.parse(e.detail);const current=await GM_getValue(KEY,null);if(current&&(current.id||String(current.savedAt))===ack.id)await GM_deleteValue(KEY);}catch{emit({status:'error'});}
  });return;
 }
 const text=e=>e?.textContent?.replace(/\s+/g,' ').trim()||'';
 const norm=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().trim().replace(/\s+/g,' ');
 const val=(doc,name)=>doc.querySelector(`[name="${name}"]`)?.value||'';
 async function deliver(payload){await GM_setValue(KEY,{id:transferId(),savedAt:Date.now(),payload});GM_openInTab(APP+'/?captura=1',{active:true,insert:true});}
 function smartPanel(title,message){
  document.getElementById('centix-smart-panel')?.remove();
  const panel=document.createElement('section');panel.id='centix-smart-panel';panel.style.cssText='position:fixed;right:20px;bottom:20px;width:370px;max-height:70vh;overflow:auto;background:#F5F5F5;color:#23333c;border:1px solid #35627A;border-radius:12px;padding:20px;z-index:99999;font:14px sans-serif;box-shadow:0 4px 24px #0003';
  const heading=document.createElement('h3');heading.textContent=title;const body=document.createElement('p');body.textContent=message;panel.append(heading,body);document.body.append(panel);return panel;
 }
 function smartButton(panel,label,action){const b=document.createElement('button');b.type='button';b.textContent=label;b.style.cssText='display:block;width:100%;margin-top:9px;padding:10px;background:#35627A;color:white;border:0;border-radius:7px;cursor:pointer';b.addEventListener('click',()=>{b.disabled=true;Promise.resolve().then(action).catch(e=>{b.disabled=false;alert(e.message);});});panel.append(b);}
 async function smartWait(check,label){const end=Date.now()+45000;while(Date.now()<end){const result=check();if(result)return result;await new Promise(r=>setTimeout(r,200));}throw Error('No terminó de cargar '+label+'.');}
 async function runSmart(){
  const job=await GM_getValue(JOB,null);if(!job)return;
  if(Date.now()-job.savedAt>15*60*1000){smartPanel('Captura caducada','Vuelve a iniciar el diagnóstico desde Centix.');return;}
  const expected=norm(job.payload.client.name);
  const searchURL='https://fiberdigital.smartolt.com/onu/configured?free_text='+encodeURIComponent(expected);
  const skip=async()=>{const current=await GM_getValue(JOB,null);if(current?.id!==job.id)throw Error('Cambió el caso pendiente. No se enviará la captura anterior.');job.payload.smartoltIssue='Consulta SmartOLT pendiente u omitida por el asesor';await deliver(job.payload);await GM_deleteValue(JOB);};
  const fail=message=>{const panel=smartPanel('SmartOLT · consulta pendiente',message);smartButton(panel,'Reintentar búsqueda',()=>{location.href=searchURL;});smartButton(panel,'Continuar sin lectura SmartOLT',skip);smartButton(panel,'Cancelar este caso',async()=>{await GM_deleteValue(JOB);panel.remove();});};
  if(location.pathname.startsWith('/auth/')){fail('Inicia sesión en SmartOLT y después vuelve a Configured para continuar. No se guardan credenciales.');return;}
  try{
   if(location.pathname==='/onu/configured'){
    if(norm(new URLSearchParams(location.search).get('free_text')||'')!==expected){location.href=searchURL;return;}
    smartPanel('SmartOLT · buscando cliente',job.payload.client.name);
    await smartWait(()=>document.querySelector('#onu_configured_list table'),'resultados de búsqueda');
    await new Promise(r=>setTimeout(r,1500));
    const matches=[...document.querySelectorAll('#onu_configured_list tr')].filter(r=>norm(text(r.querySelector('.onu-list-name-text')))===expected).map(r=>({path:r.querySelector('a[href^="/onu/view/"]')?.getAttribute('href'),description:[...r.cells].slice(3,6).map(text).join(' · ')})).filter(r=>/^\/onu\/view\/\d+$/.test(r.path||''));
    const unique=[...new Map(matches.map(m=>[m.path,m])).values()];
    const choose=async m=>{const current=await GM_getValue(JOB,null);if(current?.id!==job.id)throw Error('Hay otro diagnóstico pendiente. Reinicia desde Centix.');await GM_setValue(JOB,{...job,selectedONU:m.path.split('/').pop()});location.href=m.path;};
    if(unique.length===1){await choose(unique[0]);return;}
    if(!unique.length){fail('No se encontró una coincidencia exacta de '+job.payload.client.name+'. No se elegirá otra persona ni una coincidencia parcial.');return;}
    const panel=smartPanel('Selecciona la ONU correcta','Hay '+unique.length+' coincidencias exactas. Confirma el equipo antes de consultar.');for(const m of unique)smartButton(panel,m.description,()=>choose(m));smartButton(panel,'Continuar sin SmartOLT',skip);return;
   }
   if(!/^\/onu\/view\/\d+$/.test(location.pathname)){location.href=searchURL;return;}
   const onuId=location.pathname.split('/').pop();if(job.selectedONU!==onuId){location.href=searchURL;return;}
   const label=key=>{const dt=[...document.querySelectorAll('dt')].find(d=>text(d)===key);return text(dt?.nextElementSibling);};
   smartPanel('SmartOLT · leyendo estado',job.payload.client.name);
   await smartWait(()=>label('Name')&&document.querySelector('#onu_status_value .so-pill-text'),'perfil y estado de ONU');
   if(norm(label('Name'))!==expected)throw Error('El nombre de la ONU no corresponde al cliente de Centix.');
   document.querySelector('#onu_status_refresh')?.click();
   const started=Date.now();let last='',since=0,reading;
   await smartWait(()=>{
    const raw=text(document.querySelector('#onu_status_value .so-pill-text'));
    const state=/^online$/i.test(raw)?'Online':/power\s*fail/i.test(raw)?'Power fail':/^(los|loss of signal|losi)$/i.test(raw)?'LOS':/olt.*unreachable/i.test(raw)?'OLT unreachable':/offline/i.test(raw)?'Offline':'No obtenido';
    if(state==='No obtenido'||Date.now()-started<2500)return false;
    const meters=[...document.querySelectorAll('#signal_wrapper .so-meter')];
    const meter=pattern=>{const el=meters.find(m=>pattern.test(text(m.querySelector('.so-meter-name'))));const rawValue=text(el?.querySelector('.so-meter-val'));const match=rawValue.match(/[-+]?\d+(?:[.,]\d+)?/);return {value:match?Number(match[0].replace(',','.')):null,historical:state!=='Online'||!!el?.classList.contains('so-meter-stale')};};
    const optical=meter(/ONU\s*Rx.*1490/i),ret=meter(/OLT\s*Rx.*1310/i);
    if(state==='Online'&&(optical.value===null||ret.value===null||optical.historical||ret.historical))return false;
    reading={onuId,name:label('Name'),serial:label('SN'),model:label('ONU type'),state,rawState:raw,optical,returnSignal:ret,observedAt:new Date().toISOString()};
    const fingerprint=JSON.stringify({...reading,observedAt:''});if(fingerprint!==last){last=fingerprint;since=Date.now();return false;}return Date.now()-since>=1000;
   },'lectura óptica estable');
   const current=await GM_getValue(JOB,null);if(current?.id!==job.id)throw Error('Cambió el caso pendiente; no se mezclarán clientes.');
   const payload={...job.payload,smartolt:reading};await deliver(payload);await GM_deleteValue(JOB);
   const panel=smartPanel('Lectura SmartOLT preparada',reading.state+' · '+reading.name+'. Revisa el reporte en la web. El router aún no fue consultado.');smartButton(panel,'Descargar copia JSON local',()=>download(payload));
  }catch(e){fail(e.message);}
 }
 if(location.hostname==='fiberdigital.smartolt.com'){void runSmart();return;}

 function rows(doc,id){
  const table=doc.querySelector('#'+id);if(!table)throw Error('No se encontró '+id+'. Revisa la sesión y vuelve a intentar.');
  const heads=[...table.querySelectorAll('thead tr:first-child th')].map(text).map(norm);
  if(!heads.length)throw Error('No se pudieron leer las columnas de '+id+'.');
  return [...table.querySelectorAll('tbody tr')].filter(r=>!r.classList.contains('child')&&!r.querySelector('.dataTables_empty,.dt-empty')).map(r=>{
   if(r.cells.length!==heads.length)throw Error('Las columnas de '+id+' no coinciden. No se usarán datos incompletos.');
   return Object.fromEntries(heads.map((h,i)=>[h,text(r.cells[i])]));
  });
 }
 const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
 function assertClient(id){
  const current=new URLSearchParams(location.hash.split('?')[1]).get('user');
  if(current!==id)throw Error('Cambió el perfil durante la lectura. Repite el diagnóstico.');
 }
 async function until(check,label,id){
  const end=Date.now()+60000;
  while(Date.now()<end){assertClient(id);const result=check();if(result)return result;await pause(150);}
  throw Error('No terminó de cargar '+label+'. Abre esa pestaña y comprueba la sesión. No se interpretó como cero registros.');
 }
 function visible(el){return !!el&&el.getClientRects().length>0&&getComputedStyle(el).visibility!=='hidden';}
 function busy(pane){
  return [...pane.querySelectorAll('.dataTables_processing,.dt-processing,.fa-spinner,.fa-spin,[aria-busy="true"]')].some(visible)||/^(?:cargando|loading|procesando)[.\s…]*$/i.test(text(pane));
 }
 function tableReady(table){
  if(!table||!table.isConnected)return false;
  const pane=table.closest('.tab-pane')||table.parentElement;
  if(busy(pane))return false;
  const wrapper=document.getElementById(table.id+'_wrapper');
  const info=text(wrapper?.querySelector('.dataTables_info,.dt-info'));
  if(/cargando|loading|procesando/i.test(info))return false;
  const body=table.querySelector('tbody');
  const heads=table.querySelectorAll('thead tr:first-child th').length;
  return !!body&&heads>0&&(!!body.querySelector('td.dataTables_empty,td.dt-empty')||[...body.querySelectorAll('tr')].some(r=>r.cells.length===heads&&!r.classList.contains('child')&&text(r)));
 }
 function progress(message){const b=document.getElementById('centix-start-diagnosis');if(b)b.textContent=message;}
 async function stableTable(paneId,tableId,id,after=0,previous=null){
  let last=null,stableSince=0,lastTable=null;
  await until(()=>{
   const pane=document.getElementById(paneId),table=pane?.querySelector('#'+tableId);
   if(!tableReady(table)||Date.now()<after){last=null;stableSince=0;return false;}
   const fingerprint=text(table)+'|'+text(document.getElementById(tableId+'_info'));
   if(previous!==null&&JSON.stringify(rows(pane,tableId))===previous)return false;
   if(table!==lastTable||fingerprint!==last){lastTable=table;last=fingerprint;stableSince=Date.now();return false;}
   return Date.now()-stableSince>=1000;
  },tableId+' (esperando datos estables)',id);
 }
 function nextPage(id){
  const wrapper=document.getElementById(id+'_wrapper');
  const next=wrapper?.querySelector('.paginate_button.next,.dt-paging-button.next,[id="'+id+'_next"]');
  if(!next||next.classList.contains('disabled')||next.getAttribute('aria-disabled')==='true'||next.querySelector('[aria-disabled="true"]'))return null;
  return next.querySelector('a,button')||next;
 }
 async function loadTab(action,id){
  assertClient(id);
  const link=[...document.querySelectorAll('a[data-url]')].find(a=>{
   const u=new URL(a.getAttribute('data-url'),location.href);
   return u.origin===location.origin&&u.pathname==='/admin/ajax/viewuser'&&u.searchParams.get('action')===action&&u.searchParams.get('id')===id;
  });
  if(!link)throw Error('No se encontró la pestaña '+action+' del cliente actual.');
  const target=link.getAttribute('href');
  if(!/^#nav-tab-\d+$/.test(target||''))throw Error('La pestaña no tiene un destino reconocido.');
  progress('Abriendo '+({data_resumen:'Resumen',data_servicio:'Servicios',data_soporte:'Tickets'}[action]||action)+'…');
  const clickedAt=Date.now();link.click();
  const pane=await until(()=>{const p=document.querySelector(target);return p&&(p.classList.contains('active')||p.classList.contains('show'))?p:null;},action,id);
  return {paneId:pane.id,readyAfter:clickedAt+2500};
 }
 async function getProfile(action,id){
  const {paneId,readyAfter}=await loadTab(action,id);
  const resolvePane=()=>document.getElementById(paneId);
  if(action==='data_resumen'){
   let last='',since=0;
   await until(()=>{const pane=resolvePane();if(!pane||busy(pane)||Date.now()<readyAfter)return false;const v=val(pane,'cliente[id]'),name=val(pane,'cliente[nombre]'),state=text(pane.querySelector('.dv-state-user'));if(v!==id||!name||!state)return false;const fingerprint=v+'|'+name+'|'+state;if(fingerprint!==last){last=fingerprint;since=Date.now();return false;}return Date.now()-since>=1000;},'Resumen (esperando datos estables)',id);
   return resolvePane().cloneNode(true);
  }
  const tableId=action==='data_servicio'?'data-servicios':'data-soporte-cliente';
  progress('Esperando '+(action==='data_servicio'?'Servicios':'Tickets')+'…');
  await stableTable(paneId,tableId,id,readyAfter);
  if(action==='data_servicio')await stableTable(paneId,'data-almacen-asignado',id,readyAfter);
  let pane=resolvePane();
  // Read every UI page. Never execute scripts from fetched HTML or submit Centix forms.
  const snapshot=pane.cloneNode(true);
  for(const targetId of action==='data_servicio'?['data-servicios','data-almacen-asignado']:['data-soporte-cliente']){
   let live=pane.querySelector('#'+targetId);
   const wrapper=document.getElementById(targetId+'_wrapper');
   const first=wrapper?.querySelector('.paginate_button.first:not(.disabled),.dt-paging-button.first:not(.disabled)');
   // Most profiles start on page 1. If the user navigated earlier, reset using a visible page-1 control.
   const pageOne=first||[...wrapper?.querySelectorAll('.paginate_button a,.paginate_button button,.dt-paging-button')||[]].find(e=>text(e)==='1');
   const signature=()=>JSON.stringify(rows(pane,targetId));
   if(pageOne){pageOne.click();await stableTable(paneId,targetId,id,Date.now()+500);pane=resolvePane();live=pane.querySelector('#'+targetId);}
   const all=[],seen=new Set();
   for(let page=0;page<100;page++){
    await stableTable(paneId,targetId,id);pane=resolvePane();live=pane.querySelector('#'+targetId);progress('Leyendo '+(targetId==='data-soporte-cliente'?'Tickets':targetId==='data-servicios'?'Servicios':'Equipos')+' · página '+(page+1)+'…');
    const values=rows(pane,targetId),sig=JSON.stringify(values);
    if(seen.has(sig))throw Error('La paginación de '+targetId+' repitió la misma página. Lectura cancelada.');
    seen.add(sig);all.push(...[...live.querySelectorAll('tbody tr')].filter(r=>!r.classList.contains('child')&&!r.querySelector('.dataTables_empty,.dt-empty')).map(r=>r.cloneNode(true)));
    const next=nextPage(targetId);if(!next)break;
    if(page===99)throw Error('Demasiadas páginas para confirmar la lectura completa.');
    next.click();await stableTable(paneId,targetId,id,Date.now()+500,sig);pane=resolvePane();live=pane.querySelector('#'+targetId);
   }
   const info=text(wrapper?.querySelector('.dataTables_info,.dt-info'));
   const total=info.match(/(?:de un total de|of)\s+([\d.,]+)/i);
   if(total&&all.length!==Number(total[1].replace(/[.,]/g,'')))throw Error('Lectura incompleta de '+targetId+': '+all.length+' filas de '+total[1]+'. No se continuará con datos parciales.');
   const body=snapshot.querySelector('#'+targetId+' tbody');body.replaceChildren(...all);
  }
  return snapshot;
 }
 function download(payload){const url=URL.createObjectURL(new Blob([JSON.stringify(payload,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='centix-caso-'+payload.client.id+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);}
 function mount(){
  const old=document.getElementById('centix-start-diagnosis');
  if(!location.hash.startsWith('#ajax/viewuser?')){old?.remove();return;}if(old)return;
  const b=document.createElement('button');b.id='centix-start-diagnosis';b.type='button';b.textContent='Iniciar diagnóstico · v0.3.0';
  b.style.cssText='position:fixed;bottom:26px;right:26px;z-index:99999;background:#35627A;color:#fff;border:0;padding:14px 20px;border-radius:10px;font:600 14px sans-serif;box-shadow:0 5px 22px #0003;cursor:pointer';
  b.addEventListener('click',async()=>{
   if(!confirm('ANTES DE INICIAR\n\n1. Tener SmartOLT abierto con la cuenta del técnico iniciada.\n2. Tener acceso a la red de Centix o la VPN activa para consultar el router.\n\nESTADO DE ESTA VERSIÓN: se captura Centix y se buscará el cliente en SmartOLT. El ingreso automático al router aún no está implementado; sus parámetros quedarán como NO OBTENIDOS.\n\n¿Iniciar captura de Centix y consulta SmartOLT?'))return;
   const initial=location.hash;const id=new URLSearchParams(initial.split('?')[1]).get('user');if(!id||!/^\d+$/.test(id))return alert('Abre primero un perfil de cliente.');
   b.disabled=true;b.textContent='Recopilando datos…';
   try{
    const summary=await getProfile('data_resumen',id);
    const name=val(summary,'cliente[nombre]');const admin=text(summary.querySelector('.dv-state-user'));
    if(!name||!admin)throw Error('No se pudo confirmar el nombre o el estado administrativo.');
    const services=await getProfile('data_servicio',id);
    const tickets=await getProfile('data_soporte',id);
    if(location.hash!==initial)throw Error('Cambió el perfil durante la lectura. Repite el diagnóstico.');
    const payload={schema:'centix-intake-v1',observedAt:new Date().toISOString(),client:{id,name,administrative:admin},services:rows(services,'data-servicios').map(r=>({id:r.ID||'',plan:r.PLAN||'',ip:r.IP||''})),equipment:rows(services,'data-almacen-asignado').map(r=>({model:r.EQUIPO||'',serial:r['Nº SERIE']||r['N° SERIE']||''})),tickets:rows(tickets,'data-soporte-cliente').map(r=>({number:r['Nº']||r['N°']||'',subject:r.ASUNTO||'',department:r.DEPARTAMENTO||'',technician:r.TECNICO||'',createdAt:r.FECHA||'',state:r.ESTADO||''})),scope:'Lectura de tablas cargadas en las pestañas de Centix y de sus páginas disponibles. SmartOLT y router no consultados.'};
    if(!payload.services.length)throw Error('No se encontró ningún servicio de internet tras cargar la tabla. Revisa Servicios; no se preparará un diagnóstico sin confirmar el servicio.');
    if(payload.services.some(s=>!s.id||!s.plan)||payload.tickets.some(t=>!t.number||!t.department||!t.state))throw Error('Faltan columnas esenciales del servicio o ticket. Lectura cancelada.');
    const msg='Se preparó el caso de '+name+'.\nServicios: '+payload.services.length+' · Tickets recibidos: '+payload.tickets.length+'.\nSe abrirá SmartOLT para buscar al cliente y consultar su estado y señales. El guardado en Supabase requiere revisión y confirmación en la web. ¿Consultar SmartOLT?';
    if(!confirm(msg))return;
    if(norm(admin)!=='ACTIVO'){payload.smartoltIssue='Consulta técnica detenida por estado administrativo';await deliver(payload);}
    else{await GM_setValue(JOB,{id:transferId(),savedAt:Date.now(),payload});GM_openInTab('https://fiberdigital.smartolt.com/onu/configured?free_text='+encodeURIComponent(norm(name)),{active:true,insert:true});}
   }catch(e){alert('Diagnóstico no iniciado: '+e.message);}finally{b.disabled=false;b.textContent='Iniciar diagnóstico · v0.3.0';}
  });document.body.appendChild(b);
 }
 mount();new MutationObserver(mount).observe(document.body,{childList:true,subtree:true});window.addEventListener('hashchange',mount);
})();
