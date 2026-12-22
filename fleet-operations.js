/* NEXIS - tableau operationnel en lecture seule du stockage local existant.
   Ne remplace pas fleet-maintenance.js et ne modifie jamais les donnees. */
(function(){
'use strict';
var KEY='nexis_fleet_safe_preview_v1';
var groupFilter='all', expandedUrgent=false;
var $=function(id){return document.getElementById(id)};
var escapeHtml=function(v){return String(v==null?'':v).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})};
var formatNumber=function(n){return new Intl.NumberFormat('fr-FR').format(Number(n)||0)};
var norm=function(v){return String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim()};
var validNum=function(n){return n!==''&&n!==null&&n!==undefined&&Number.isFinite(Number(n))};
var dateToday=function(){return new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Dakar',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())};
var daysTo=function(s){if(!s||!/^\d{4}-\d{2}-\d{2}$/.test(String(s)))return null;var a=Date.parse(String(s)+'T12:00:00Z'),b=Date.parse(dateToday()+'T12:00:00Z');return Number.isFinite(a)?Math.round((a-b)/86400000):null};
var pretty=function(s){return s&&/^\d{4}-\d{2}-\d{2}/.test(String(s))?String(s).slice(8,10)+'/'+String(s).slice(5,7)+'/'+String(s).slice(0,4):'À renseigner'};
var badge=function(label,level){return '<span class="ops-badge ops-'+level+'">'+escapeHtml(label)+'</span>'};
function readData(){try{var v=JSON.parse(localStorage.getItem(KEY));return v&&Array.isArray(v.vehicles)&&Array.isArray(v.maintenances)&&Array.isArray(v.documents)?v:null}catch(_){return null}}
function vehicleGroup(v){
 var type=norm(v.type),description=norm([v.brand,v.model].join(' '));
 if(/plateau|tautliner|remorque|semi|porte.conteneur/.test(type)||(/fruehauf|krone|weka/.test(description)&&type!=='tracteur'))return 'trailers';
 if(/tracteur|camion/.test(type)||/actros|stralis|kerax/.test(description))return 'tractors';
 return 'other';
}
function currentMaintenance(data){
 var newest=new Map();
 data.maintenances.forEach(function(m){
  var key=String(m.vehicleId||'')+'|'+norm(m.type);
  var old=newest.get(key);
  if(!old||String(m.date||'')>=String(old.date||''))newest.set(key,m)
 });
 return Array.from(newest.values());
}
function currentDocuments(data){
 var newest=new Map();
 data.documents.forEach(function(d){
  var key=String(d.vehicleId||'')+'|'+norm(d.kind);
  var old=newest.get(key);
  if(!old||String(d.end||d.start||'')>=String(old.end||old.start||''))newest.set(key,d)
 });
 return Array.from(newest.values());
}
function evaluateMaintenance(m,v){
 var isTruck=v&&vehicleGroup(v)==='tractors',hasKm=validNum(m.nextKm);
 var kmLeft=isTruck&&hasKm&&validNum(v.km)?Number(m.nextKm)-Number(v.km):null;
 var dateLeft=daysTo(m.nextDate),unknownKm=isTruck&&hasKm&&!validNum(v.km);
 var due=kmLeft!==null&&kmLeft<=0||dateLeft!==null&&dateLeft<=0;
 var soon=kmLeft!==null&&kmLeft<=3000||dateLeft!==null&&dateLeft<=30;
 var none=!hasKm&&!m.nextDate;
 return {level:due?'red':soon?'orange':unknownKm||none?'missing':'green',kmLeft:kmLeft,dateLeft:dateLeft,unknownKm:unknownKm,
 label:due?'À traiter':soon?'À prévoir':unknownKm?'Compteur requis':none?'Échéance à définir':'À jour'};
}
function docEvents(d,v){
 var r=[];
 if(d.end)r.push({type:'document',id:d.id,vehicle:v,kind:d.kind,label:d.kind+' · '+(v?.plate||'Parc'),days:daysTo(d.end),date:d.end});
 if(d.paymentDue&&!d.paidOn)r.push({type:'document',id:d.id,vehicle:v,kind:d.kind,label:'Paiement '+d.kind+' · '+(v?.plate||'Parc'),days:daysTo(d.paymentDue),date:d.paymentDue});
 return r.filter(function(e){return e.days!==null});
}
function linked(data){
 var index=new Map(data.vehicles.map(function(v){return [v.id,v]}));
 var ms=currentMaintenance(data).map(function(m){return {record:m,vehicle:index.get(m.vehicleId),status:evaluateMaintenance(m,index.get(m.vehicleId))}});
 var docs=currentDocuments(data),events=[];
 docs.forEach(function(d){events.push.apply(events,docEvents(d,index.get(d.vehicleId)))});
 return {ms:ms,docs:docs,events:events};
}
function opsButton(kind,id,label){return '<button type="button" class="ops-action" data-edit="'+escapeHtml(kind)+'" data-id="'+escapeHtml(id)+'" aria-label="'+escapeHtml(label)+'">Modifier ↗</button>'}
function eventView(item){
 var s=item.days===0?"Aujourd'hui":item.days<0?'En retard de '+(-item.days)+' j':'Dans '+item.days+' j';
 return '<div class="ops-line"><div class="ops-line-content"><strong>'+escapeHtml(item.label)+'</strong><small>'+pretty(item.date)+' · '+escapeHtml(s)+'</small></div>'+badge(s,item.days<=0?'red':item.days<=30?'orange':'blue')+opsButton(item.type,item.id,'Modifier l’échéance')+'</div>'
}
function maintenanceView(item){
 var s=item.status, m=item.record,v=item.vehicle;
 var bits=[];
 if(s.kmLeft!==null)bits.push((s.kmLeft<=0?'Dépassé de '+formatNumber(-s.kmLeft)+' km':'Dans '+formatNumber(s.kmLeft)+' km')+' · objectif '+formatNumber(m.nextKm)+' km');
 else if(s.unknownKm)bits.push('Compteur actuel manquant');
 if(s.dateLeft!==null)bits.push('Date '+pretty(m.nextDate)+(s.dateLeft<=0?' · en retard':' · dans '+s.dateLeft+' j'));
 if(!bits.length)bits.push('Prochaine échéance non renseignée');
 return '<div class="ops-line"><div class="ops-line-content"><strong>'+escapeHtml(v?.plate||'Véhicule inconnu')+' · '+escapeHtml(m.type)+'</strong><small>'+escapeHtml(bits.join(' / '))+'</small></div>'+badge(s.label,s.level)+opsButton('maintenance',m.id,'Modifier l’entretien')+'</div>'
}
function vehicleWarnings(data,info,v){
 var ms=info.ms.filter(function(x){return x.record.vehicleId===v.id});
 var ev=info.events.filter(function(x){return x.vehicle&&x.vehicle.id===v.id});
 var isTruck=vehicleGroup(v)==='tractors';
 var red=ms.some(function(x){return x.status.level==='red'})||ev.some(function(x){return x.days<=0})||norm(v.status)==='immobilise';
 var orange=ms.some(function(x){return x.status.level==='orange'})||ev.some(function(x){return x.days<=30})||(isTruck&&!validNum(v.km));
 return red?badge('À traiter','red'):orange?badge('À surveiller','orange'):badge('Suivi normal','green');
}
function nextDates(info,v){
 var all=info.events.filter(function(e){return e.vehicle&&e.vehicle.id===v.id});
 all.sort(function(a,b){return a.days-b.days});
 return all[0]||null;
}
function nextMaintenance(info,v){
 var all=info.ms.filter(function(x){return x.record.vehicleId===v.id});
 if(!all.length)return 'Planning non renseigné';
 var sorted=all.slice().sort(function(a,b){
  var rank=function(x){return ({red:0,orange:1,missing:2,green:3})[x.status.level]??4};
  return rank(a)-rank(b)
 });
 var item=sorted[0],x=item.record,s=item.status,text=x.type;
 if(s.kmLeft!==null)text+=' · '+(s.kmLeft<=0?'dépassé de '+formatNumber(-s.kmLeft):'dans '+formatNumber(s.kmLeft))+' km';
 else if(s.dateLeft!==null)text+=' · '+pretty(x.nextDate);
 else if(s.unknownKm)text+=' · compteur absent';
 else text+=' · date/km à définir';
 return text;
}
function renderPriorities(data,info){
 var urgency=[];
 info.ms.filter(function(o){return o.status.level==='red'}).forEach(function(o){urgency.push({severity:0,time:Math.min(o.status.dateLeft??9999,o.status.kmLeft===null?9999:o.status.kmLeft/100),html:maintenanceView(o)})});
 info.events.filter(function(o){return o.days<=0}).forEach(function(o){urgency.push({severity:0,time:o.days,html:eventView(o)})});
 urgency.sort(function(a,b){return a.severity-b.severity||a.time-b.time});
 var urgent=$('ops-urgent');if(urgent)urgent.innerHTML=urgency.length?urgency.slice(0,expandedUrgent?urgency.length:4).map(function(o){return o.html}).join(''):'<div class="ops-empty">Aucune échéance connue dépassée. Vérifier les suivis incomplets.</div>';
 var exp=$('ops-urgent-expand');if(exp){exp.hidden=urgency.length<=4;exp.textContent=expandedUrgent?'Afficher moins':'Voir les '+urgency.length+' urgences'};
 var count=$('ops-urgent-count');if(count)count.textContent=urgency.length+' à traiter';
 var trackers=data.vehicles.filter(function(v){return vehicleGroup(v)==='tractors'}).map(function(v){
  var pending=info.ms.filter(function(o){return o.record.vehicleId===v.id&&o.status.kmLeft!==null}).sort(function(a,b){return a.status.kmLeft-b.status.kmLeft})[0];
  var unknown=!validNum(v.km);
  var left=pending?pending.status.kmLeft:null;
  return {v:v,unknown:unknown,left:left,rank:unknown?1:left!==null&&left<=0?0:left!==null&&left<=3000?2:3};
 }).sort(function(a,b){return a.rank-b.rank||(a.left??999999)-(b.left??999999)});
 var odo=$('ops-odometer');
 if(odo)odo.innerHTML=trackers.length?trackers.slice(0,6).map(function(o){
  var v=o.v;
  var status=o.unknown?badge('À renseigner','missing'):o.left!==null&&o.left<=0?badge('Vidange échue','red'):o.left!==null&&o.left<=3000?badge('Échéance proche','orange'):'';
  var detail=o.unknown?'Compteur non renseigné':formatNumber(v.km)+' km';
  if(!o.unknown&&o.left!==null)detail+=' · '+(o.left<=0?'dépassé de '+formatNumber(-o.left):'reste '+formatNumber(o.left))+' km';
  if(v.kmUpdatedAt)detail+=' · relevé '+pretty(v.kmUpdatedAt);
  return '<div class="ops-line ops-odo"><div class="ops-line-content"><strong>'+escapeHtml(v.plate)+'</strong><small>'+escapeHtml(detail)+'</small></div>'+status+'<button type="button" class="ops-action" data-mileage="'+escapeHtml(v.id)+'">Actualiser ↗</button></div>'
 }).join(''):'<div class="ops-empty">Aucun tracteur renseigné.</div>';
 var future=info.events.filter(function(o){return o.days>0}).map(function(o){return {time:o.days,html:eventView(o)}});
 info.ms.forEach(function(o){var d=o.status.dateLeft;if(d!==null&&d>0)future.push({time:d,html:maintenanceView(o)})});
 future.sort(function(a,b){return a.time-b.time});
 var upcoming=$('ops-upcoming');if(upcoming)upcoming.innerHTML=future.length?future.slice(0,5).map(function(o){return o.html}).join(''):'<div class="ops-empty">Aucune date future renseignée : ajoute les échéances pour les anticiper.</div>';
 var next=$('ops-upcoming-count');if(next)next.textContent=future.filter(function(o){return o.time<=30}).length+' dans les 30 jours';
 var total=$('ops-truck-count');if(total)total.textContent=data.vehicles.filter(function(v){return vehicleGroup(v)==='tractors'}).length;
 var semi=$('ops-trailer-count');if(semi)semi.textContent=data.vehicles.filter(function(v){return vehicleGroup(v)==='trailers'}).length;
}
function renderFleet(data,info){
 var q=norm($('vehicle-search')?.value);
 var matches=function(v){return !q||norm([v.plate,v.brand,v.model,v.driver,v.type].join(' ')).includes(q)};
 var categories=[
  {key:'tractors',name:'Tracteurs & camions',desc:'Compteurs, vidanges et échéances kilométriques.',icon:'🚛'},
  {key:'trailers',name:'Semi-remorques & plateaux',desc:'Contrôles techniques, assurances et entretiens par date.',icon:'🚚'},
  {key:'other',name:'Autres matériels',desc:'À reclasser si nécessaire dans la fiche véhicule.',icon:'📦'}
 ];
 var groups=$('ops-fleet-groups');if(!groups)return;
 var allCounts={all:data.vehicles.length,tractors:0,trailers:0,other:0};
 data.vehicles.forEach(function(v){allCounts[vehicleGroup(v)]++});
 document.querySelectorAll('[data-ops-group]').forEach(function(b){
  var key=b.dataset.opsGroup;
  b.classList.toggle('active',groupFilter===key);
  b.setAttribute('aria-pressed',groupFilter===key?'true':'false');
  var count=b.querySelector('.ops-filter-count');
  if(count)count.textContent=allCounts[key]||0;
 });
 var html='';
 categories.forEach(function(c){
  if(groupFilter!=='all'&&c.key!==groupFilter)return;
  var rows=data.vehicles.filter(function(v){return vehicleGroup(v)===c.key&&matches(v)});
  if(!rows.length&&c.key==='other'&&groupFilter==='all')return;
  html+='<section class="ops-vehicle-group"><div class="ops-group-head"><div class="ops-group-title"><span class="ops-group-icon">'+c.icon+'</span><div><h3>'+c.name+' <span>'+rows.length+'</span></h3><p>'+c.desc+'</p></div></div></div>';
  if(!rows.length){html+='<div class="ops-empty">Aucun véhicule correspondant à cette catégorie et à la recherche.</div></section>';return}
  html+='<div class="tables"><table class="table ops-fleet-table"><thead><tr><th>Immatriculation</th><th>Véhicule</th><th>'+(c.key==='tractors'?'Compteur actuel':'Affectation')+'</th><th>Prochain entretien</th><th>Échéance documentaire</th><th>État de suivi</th><th>Actions</th></tr></thead><tbody>';
  rows.sort(function(a,b){return String(a.plate||'').localeCompare(String(b.plate||''))}).forEach(function(v){
   var next=nextDates(info,v),km=c.key==='tractors'?(validNum(v.km)?formatNumber(v.km)+' km':'Non renseigné'):(v.driver||'—');
   var due=next?pretty(next.date)+' · '+next.kind:'Non renseignée';
   var actions='<button class="icon-btn" data-edit="vehicle" data-id="'+escapeHtml(v.id)+'" title="Modifier la fiche">✎</button>';
   if(c.key==='tractors')actions+='<button class="icon-btn" data-mileage="'+escapeHtml(v.id)+'" title="Actualiser le compteur">◉</button>';
   actions+='<button class="icon-btn" data-tab-target="maintenance" title="Voir les entretiens">☷</button>';
   html+='<tr><td><strong>'+escapeHtml(v.plate||'À identifier')+'</strong><div class="ops-type-caption">'+escapeHtml(v.type||'Type non renseigné')+'</div></td><td>'+escapeHtml([v.brand,v.model].filter(Boolean).join(' ')||'Non renseigné')+'</td><td>'+escapeHtml(km)+'</td><td>'+escapeHtml(nextMaintenance(info,v))+'</td><td>'+escapeHtml(due)+'</td><td>'+vehicleWarnings(data,info,v)+'</td><td><div class="table-buttons">'+actions+'</div></td></tr>';
  });
  html+='</tbody></table></div></section>';
 });
 groups.innerHTML=html||'<div class="ops-empty">Aucun véhicule pour ce filtre.</div>';
}
function renderMaintenance(data,info){
 var sorted=info.ms.slice().sort(function(a,b){
  var ranks={red:0,orange:1,missing:2,green:3};
  var r=(ranks[a.status.level]??4)-(ranks[b.status.level]??4);
  if(r)return r;
  return (a.status.dateLeft??9999)-(b.status.dateLeft??9999)||(a.status.kmLeft??999999)-(b.status.kmLeft??999999)
 });
 var elm=$('ops-maint-priority');
 if(!elm)return;
 elm.innerHTML=sorted.length?sorted.slice(0,8).map(maintenanceView).join(''):'<div class="ops-empty">Aucun entretien enregistré.</div>';
 var el=$('ops-maint-notice');if(el)el.textContent='Dernier entretien par véhicule et par type · '+sorted.length+' suivis actifs. Les anciennes interventions restent dans l’historique.';
}
function render(){
 var data=readData();
 if(!data){
  ['ops-urgent','ops-odometer','ops-upcoming','ops-maint-priority','ops-fleet-groups'].forEach(function(id){if($(id))$(id).innerHTML='<div class="ops-empty">Aucune sauvegarde locale détectée. Enregistre ou importe tes fiches pour activer le classement.</div>'});
  return
 }
 var info=linked(data);
 renderPriorities(data,info);
 renderFleet(data,info);
 renderMaintenance(data,info);
}
function hubVisibility(){
 var active=document.querySelector('#tabs [data-tab].active');
 if($('ops-priority-hub'))$('ops-priority-hub').classList.toggle('hidden',Boolean(active&&['documents','audit'].includes(active.dataset.tab)));
}
var queued=false;
function queueRender(){if(queued)return;queued=true;requestAnimationFrame(function(){queued=false;render();hubVisibility()})}
document.addEventListener('click',function(e){
 var filter=e.target.closest('[data-ops-group]');
 if(filter){groupFilter=filter.dataset.opsGroup;queueRender()}
 if(e.target.closest('#ops-urgent-expand')){expandedUrgent=!expandedUrgent;queueRender()}
 if(e.target.closest('[data-tab]')||e.target.closest('[data-tab-target]'))requestAnimationFrame(hubVisibility)
});
if($('vehicle-search'))$('vehicle-search').addEventListener('input',queueRender);
var watched=['vehicle-body','maintenance-body','audit-overview','documents-overview'];
watched.forEach(function(id){var node=$(id);if(node)new MutationObserver(queueRender).observe(node,{childList:true})});
window.addEventListener('storage',function(e){if(e.key===KEY)queueRender()});
render();hubVisibility();
})();