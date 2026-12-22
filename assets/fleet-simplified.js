/* NEXIS: interface simplifiée, lecture seule du suivi opérationnel. */
(function(){
'use strict';
const KEY='nexis_fleet_safe_preview_v1';
const $=id=>document.getElementById(id);
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const norm=x=>String(x||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const valid=x=>x!==''&&x!==null&&x!==undefined&&Number.isFinite(Number(x));
const number=x=>new Intl.NumberFormat('fr-FR').format(Number(x)||0);
const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Dakar',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const days=s=>{if(!s||!/^\d{4}-\d{2}-\d{2}$/.test(String(s)))return null;return Math.round((Date.parse(s+'T12:00:00Z')-Date.parse(today()+'T12:00:00Z'))/86400000)};
const fmt=s=>s&&/^\d{4}-\d{2}-\d{2}$/.test(String(s))?s.slice(8)+'/'+s.slice(5,7)+'/'+s.slice(0,4):'Non renseigné';
let priority='urgent',showAll=false;
function get(){try{let db=JSON.parse(localStorage.getItem(KEY));return db&&Array.isArray(db.vehicles)&&Array.isArray(db.maintenances)&&Array.isArray(db.documents)?db:null}catch(e){return null}}
function group(v){let a=norm(v.type),b=norm([v.brand,v.model].join(' '));if(/plateau|tautliner|remorque|semi|porte.conteneur/.test(a)||/fruehauf|krone|weka/.test(b))return 'trailers';if(/tracteur|camion/.test(a)||/actros|stralis|kerax/.test(b))return 'tractors';return 'other'}
function latest(items,keyFn,dateFn){const m=new Map;items.forEach(x=>{const k=keyFn(x),old=m.get(k);if(!old||String(dateFn(x)||'')>=String(dateFn(old)||''))m.set(k,x)});return [...m.values()]}
function tasks(db){
 const veh=new Map(db.vehicles.map(v=>[v.id,v]));
 const output=[],ids=new Set;
 function add(t){const key=t.group+'|'+t.kind+'|'+t.id;if(!ids.has(key)){ids.add(key);output.push(t)}}
 latest(db.maintenances,m=>m.vehicleId+'|'+norm(m.type),m=>m.date).forEach(m=>{
  let v=veh.get(m.vehicleId),km=group(v||{})==='tractors'&&valid(m.nextKm)&&valid(v?.km)?Number(m.nextKm)-Number(v.km):null;
  let date=days(m.nextDate),noKm=group(v||{})==='tractors'&&valid(m.nextKm)&&!valid(v?.km);
  let rank=km!==null&&km<=0||date!==null&&date<=0?'urgent':km!==null&&km<=3000||date!==null&&date<=30?'soon':(!m.nextDate&&!valid(m.nextKm))||noKm?'missing':null;
  if(rank){let details=[];
    if(km!==null)details.push(km<=0?number(-km)+' km dépassés':number(km)+' km restants');
    if(date!==null)details.push(date<=0?'Date dépassée · '+fmt(m.nextDate):fmt(m.nextDate));
    if(noKm)details.push('Compteur non renseigné');
    if(!details.length)details.push('Prochaine échéance manquante');
    add({group:rank,kind:'Entretien · '+(m.type||'À définir'),id:m.id,record:'maintenance',plate:v?.plate||'Véhicule inconnu',detail:details.join(' · '),order:date??(km===null?9000:km/100)})}
 });
 latest(db.documents,d=>d.vehicleId+'|'+norm(d.kind),d=>d.end||d.start).forEach(d=>{
  const v=veh.get(d.vehicleId),base=v?.plate||'Non affecté';
  for(const type of [{date:d.end,label:'Expiration · '+d.kind},{date:!d.paidOn?d.paymentDue:null,label:'Paiement · '+d.kind}]){
   if(!type.date)continue;
   const delta=days(type.date);if(delta===null)continue;
   const category=delta<=0?'urgent':delta<=30?'soon':null;
   if(category)add({group:category,kind:type.label,id:d.id,record:'document',plate:base,detail:fmt(type.date)+(delta<0?' · '+(-delta)+' j de retard':delta===0?' · aujourd’hui':' · dans '+delta+' j'),order:delta});
  }
  if(!d.end&&!d.paymentDue)add({group:'missing',kind:'Document · '+(d.kind||'À préciser'),id:d.id,record:'document',plate:base,detail:'Date de validité à renseigner',order:9998});
 });
 db.vehicles.filter(v=>group(v)==='tractors').forEach(v=>{
  if(!valid(v.km))add({group:'missing',kind:'Compteur kilométrique',id:v.id,record:'mileage',plate:v.plate||'Sans immatriculation',detail:'Ajouter le kilométrage actuel',order:9999});
 });
 const weight={urgent:0,soon:1,missing:2};
 output.sort((a,b)=>weight[a.group]-weight[b.group]||a.order-b.order||a.plate.localeCompare(b.plate));
 return output;
}
function taskMarkup(t){
 const action=t.record==='mileage'?'data-mileage="'+esc(t.id)+'"':'data-edit="'+esc(t.record)+'" data-id="'+esc(t.id)+'"';
 return '<div class="ops-todo-row"><div class="ops-todo-mark ops-mark-'+t.group+'">'+(t.group==='urgent'?'!':t.group==='soon'?'○':'·')+'</div><div class="ops-todo-copy"><strong>'+esc(t.plate)+'</strong><span>'+esc(t.kind)+'</span><small>'+esc(t.detail)+'</small></div><button type="button" class="ops-todo-link" '+action+' aria-label="Ouvrir '+esc(t.kind)+' de '+esc(t.plate)+'">Gérer <span>›</span></button></div>';
}
function render(){
 const db=get(),all=db?tasks(db):[];
 const count=t=>all.filter(a=>a.group===t).length;
 for(const k of ['urgent','soon','missing']){
  const e=$('ops-count-'+k);if(e)e.textContent=count(k);
 }
 const sum=$('ops-action-total');if(sum)sum.textContent=count('urgent')+count('soon');
 document.querySelectorAll('[data-ops-priority]').forEach(b=>{let active=b.dataset.opsPriority===priority;b.classList.toggle('active',active);b.setAttribute('aria-pressed',String(active))});
 const filtered=all.filter(t=>t.group===priority);
 const list=$('ops-focus-list');if(list)list.innerHTML=filtered.length?(showAll?filtered:filtered.slice(0,4)).map(taskMarkup).join(''):'<div class="ops-todo-empty">'+(db?priority==='urgent'?'Aucune urgence connue pour le moment.':priority==='soon'?'Aucune échéance proche enregistrée.':'Aucun point incomplet détecté.':'Aucune donnée locale disponible sur cet aperçu.')+'</div>';
 const more=$('ops-show-more');if(more){more.hidden=filtered.length<=4;more.textContent=showAll?'Afficher moins':'Afficher les '+(filtered.length-4)+' autres'};
 const tractors=$('ops-truck-count'),trailers=$('ops-trailer-count');
 if(tractors)tractors.textContent=db?db.vehicles.filter(v=>group(v)==='tractors').length:'—';
 if(trailers)trailers.textContent=db?db.vehicles.filter(v=>group(v)==='trailers').length:'—';
 const maintenance=$('ops-maint-active');
 if(maintenance&&db){
  const chosen=all.filter(t=>t.record==='maintenance'&&t.group!=='missing').slice(0,8);
  const miss=all.filter(t=>t.record==='maintenance'&&t.group==='missing').slice(0,3);
  maintenance.innerHTML=(chosen.length||miss.length)?chosen.concat(miss).map(taskMarkup).join(''):'<div class="ops-todo-empty">Aucune intervention prioritaire connue. Utilisez l’historique pour consulter les interventions passées.</div>';
 }
}
function syncTab(){
 const tab=document.querySelector('#tabs [data-tab].active')?.dataset.tab||'overview';
 document.body.classList.toggle('ops-overview-mode',tab==='overview');
 document.body.classList.toggle('ops-maint-mode',tab==='maintenance');
}
document.addEventListener('click',e=>{
 const tab=e.target.closest('[data-tab],[data-tab-target]');
 if(tab){requestAnimationFrame(syncTab);return}
 const filter=e.target.closest('[data-ops-priority]');
 if(filter){priority=filter.dataset.opsPriority;showAll=false;render();return}
 if(e.target.closest('#ops-show-more')){showAll=!showAll;render();return}
 const go=e.target.closest('[data-ops-open-fleet]');
 if(go){
  const groupName=go.dataset.opsOpenFleet;
  document.querySelector('[data-tab="vehicles"]')?.click();
  document.querySelector('[data-ops-group="'+groupName+'"]')?.click();
  requestAnimationFrame(syncTab);
 }
});
const watched=['vehicle-body','maintenance-body','documents-overview','audit-overview'];
let queued=false;const update=()=>{if(queued)return;queued=true;requestAnimationFrame(()=>{queued=false;render();syncTab()})};
watched.forEach(id=>{if($(id))new MutationObserver(update).observe($(id),{childList:true})});
window.addEventListener('storage',e=>{if(e.key===KEY)update()});
render();syncTab();
})();