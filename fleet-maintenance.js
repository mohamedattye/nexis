(() => {
'use strict';
const KEY='nexis_fleet_safe_preview_v1';
// Mode local sans connexion : aucune écriture Supabase ni partage entre navigateurs.

/* Stockage des pièces jointes dans IndexedDB (navigateur de test uniquement). */
const FILE_LIMIT=10*1024*1024,FILE_TYPES=['application/pdf','image/png','image/jpeg','image/webp'];
let filesDbPromise;
function fileDb(){return filesDbPromise||(filesDbPromise=new Promise((resolve,reject)=>{
 if(!window.indexedDB)return reject(Error('Stockage des fichiers non disponible dans ce navigateur.'));
 const req=indexedDB.open('nexis_flotte_documents_test',1);
 req.onupgradeneeded=()=>{if(!req.result.objectStoreNames.contains('docs'))req.result.createObjectStore('docs',{keyPath:'id'})};
 req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error||Error('IndexedDB indisponible.'));
}))}
async function fileIO(action,id,info){
 const db=await fileDb();
 return new Promise((resolve,reject)=>{
 const tx=db.transaction('docs',action==='get'?'readonly':'readwrite'),store=tx.objectStore('docs');
 const req=action==='get'?store.get(id):action==='put'?store.put({id,...info}):store.delete(id);
 tx.oncomplete=()=>resolve(req.result);tx.onerror=()=>reject(tx.error||Error('Erreur stockage document'));tx.onabort=()=>reject(tx.error||Error('Opération annulée'));
 })}
const getFile=id=>fileIO('get',id),saveFile=(id,f)=>fileIO('put',id,f),removeFile=id=>fileIO('delete',id);
function checkFile(file){if(!FILE_TYPES.includes(file.type))throw Error('Formats acceptés : PDF, JPG, PNG, WEBP.');if(!file.size||file.size>FILE_LIMIT)throw Error('Fichier vide ou supérieur à 10 Mo.')}
async function openFile(id){
 const win=window.open('','_blank');if(win)win.opener=null;
 try{const item=await getFile(id);if(!item?.blob)throw Error('Ce fichier est absent de ce navigateur. Sélectionnez-le à nouveau.');const url=URL.createObjectURL(item.blob);
 if(win){win.location.href=url;setTimeout(()=>URL.revokeObjectURL(url),60000)}
 else{const a=document.createElement('a');a.href=url;a.download=item.name||'document';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000)}
 }catch(e){if(win)win.close();alert('Ouverture impossible : '+e.message)}
}
let fileUndoPending=null,fileUndoRecent=null;

const $=(id)=>document.getElementById(id);
const esc=(s)=>String(s==null?'':s).replace(/[&<>"']/g,(c)=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const nf=(n)=>new Intl.NumberFormat('fr-FR').format(Number(n)||0);
const money=(n)=>n===null||n===undefined||n===''?'À renseigner':nf(n)+' FCFA';
const iso=()=>new Date().toISOString().slice(0,10);
const day=(s)=>{if(!s)return null;const d=new Date(String(s).slice(0,10)+'T12:00:00Z');return isNaN(d.getTime())?null:Math.round((d.getTime()-new Date(iso()+'T12:00:00Z').getTime())/86400000)};
const pretty=(s)=>{if(!s)return '—';let p=String(s).slice(0,10).split('-');return p.length===3?p[2]+'/'+p[1]+'/'+p[0]:'—'};
const uuid=()=>typeof crypto!=='undefined'&&crypto.randomUUID?crypto.randomUUID():String(Date.now())+Math.random().toString(36).slice(2);
const examples=()=>({
 vehicles:[{id:'v1',plate:'DEMO-001',type:'Tracteur',brand:'Mercedes-Benz',model:'Actros',km:197740,driver:'',status:'Actif',vin:'',year:2015},{id:'v2',plate:'DEMO-002',type:'Tracteur',brand:'Iveco',model:'Stralis',km:390683,driver:'',status:'Actif',vin:'',year:2016},{id:'v3',plate:'DEMO-003',type:'Plateau nu',brand:'Fruehauf',model:'Plateau',km:null,driver:'',status:'Actif',vin:'',year:2003}],
 maintenances:[{id:'m1',vehicleId:'v1',type:'Vidange',date:'2026-10-12',km:196500,nextKm:204000,nextDate:'2027-03-01',cost:80000,garage:'Atelier',note:'Exemple fictif'},{id:'m2',vehicleId:'v2',type:'Révision',date:'2026-09-10',km:380000,nextKm:390000,nextDate:'2026-12-05',cost:145000,garage:'Atelier',note:'Exemple fictif'}],
 documents:[{id:'d1',vehicleId:'v1',kind:'Visite technique',start:'2026-01-01',end:'2026-12-20',note:''},{id:'d2',vehicleId:'v2',kind:'Assurance',start:'2026-01-01',end:'2027-01-15',note:''}],
 audit:[]});
const dataForExport=(d)=>({version:1,exportedAt:new Date().toISOString(),vehicles:d.vehicles,maintenances:d.maintenances,documents:d.documents,audit:d.audit});
function getSaved(){try{const v=JSON.parse(localStorage.getItem(KEY));if(v&&Array.isArray(v.vehicles)&&Array.isArray(v.maintenances)&&Array.isArray(v.documents))return {vehicles:v.vehicles,maintenances:v.maintenances,documents:v.documents,audit:Array.isArray(v.audit)?v.audit:[]}}catch(e){}return examples()}
let db=getSaved(),tab='overview',mode=null,editingId=null,lastUndo=null,undoTimeout=null;
let documentNewKind=null;
function persist(){try{localStorage.setItem(KEY,JSON.stringify(db));return true}catch(e){alert('Stockage du navigateur saturé ou indisponible. Exportez une sauvegarde JSON.');return false}}
function vehicle(id){return db.vehicles.find(v=>v.id===id)}
function plate(id){return vehicle(id)?.plate||'Parc général'}
const normalize=s=>String(s??'').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
const families=['Tracteurs','Plateaux','Tautliners','Fourgons','Autres'];
function family(v){
 const group=s=>/plateau/.test(s)?1:/tautliner|totliner|taut-liner|rideaux/.test(s)?2:/fourgon/.test(s)?3:/tracteur/.test(s)?0:4;
 const explicit=group(normalize(v?.type));
 return explicit===4?group(normalize(v?.model)):explicit;
}
const numeric=n=>n!=null&&String(n).trim()!==''&&Number.isFinite(Number(n));
let familyFilter=-1, priorityFilter='all';
const levels=['Urgent','À prévoir','À vérifier','À jour','Historique'];
const colors=['red','orange','blue','green','gray'];
function schedule(){
 const byId=new Map(db.vehicles.map(v=>[v.id,v]));
 const lastOil=new Map();
 // Only oil changes unambiguously renew the same service. Preserve independent repairs.
 for(const x of db.maintenances){
  if(normalize(x.type)==='vidange'&&day(x.date)!==null&&day(x.date)<=0&&x.vehicleId){
   if(x.date>(lastOil.get(x.vehicleId)||''))lastOil.set(x.vehicleId,x.date);
  }
 }
 return db.maintenances.map(x=>{
  const v=byId.get(x.vehicleId), planned=day(x.date)>0;
  const target=numeric(x.nextKm)?Number(x.nextKm):null;
  const km=numeric(v?.km)?Number(v.km):null;
  const gap=target!==null&&km!==null?target-km:null;
  const date=planned&&(!x.nextDate||x.date<x.nextDate)?x.date:x.nextDate;
  const days=day(date);
  const old=normalize(x.type)==='vidange'&&x.date&&x.date<lastOil.get(x.vehicleId);
  const unknown=(target!==null&&km===null)||(!planned&&km!==null&&numeric(x.km)&&km<Number(x.km));
  const noDue=days===null&&target===null;
  const score=Math.min(gap===null?Infinity:gap/3000,days===null?Infinity:days/30);
  const rank=x.urgent?0:old?4:score<=0?0:score<=1?1:unknown||!v||noDue?2:3;
  return {x,v,km,target,gap,date,days,score,planned,unknown,s:{label:levels[rank],sort:rank,color:colors[rank]}};
 }).sort((a,b)=>a.s.sort-b.s.sort||(a.s.sort!==4&&(a.score-b.score))||String(b.x.date||'').localeCompare(String(a.x.date||'')));
}
function counter(o){
 const label=o.km===null?(o.target!==null||[0,3].includes(family(o.v))?'Saisir les km':'—'):nf(o.km)+' km';
 return !o.v||label==='—'?label:'<button type="button" class="meter" data-mileage="'+esc(o.v.id)+'" title="Actualiser le compteur">'+label+' ✎</button>';
}
function dueText(o){
 if(o.s.sort===4)return '<span class="muted">'+esc([o.target!==null?nf(o.target)+' km':'',o.date?pretty(o.date):''].filter(Boolean).join(' · ')||'—')+'</span>';
 const lines=o.x.urgent?['<b>Urgence signalée</b>']:[];
 if(o.target!==null)lines.push(nf(o.target)+' km <b>'+(o.gap===null?'Compteur manquant':o.gap===0?'Seuil atteint':nf(Math.abs(o.gap))+' km '+(o.gap<0?'de dépassement':'restants'))+'</b>');
 if(o.days!==null)lines.push(pretty(o.date)+' <b>'+(o.days===0?'Aujourd’hui':o.days<0?(-o.days)+' j de retard':'Dans '+o.days+' j')+'</b>');
 if(o.unknown&&o.km!==null)lines.push('Compteur à vérifier');
 return lines.join('<br>')||'Échéance à renseigner';
}
function filters(id,values,selected){
 $(id).innerHTML=values.map(([value,name,count])=>'<button type="button" data-choice="'+value+'" aria-pressed="'+(value===selected)+'">'+name+' <b>'+count+'</b></button>').join('');
}
function drawPriorities(active){
 filters('priority-tabs',[['all','Tout',active.length],...levels.slice(0,3).map((name,i)=>[String(i),name,active.filter(o=>o.s.sort===i).length])],priorityFilter);
 const rows=active.filter(o=>priorityFilter==='all'||String(o.s.sort)===priorityFilter);
 $('maintenance-overview').innerHTML=rows.map(o=>'<div class="job rank'+o.s.sort+'"><div>'+pill(o.s)+'<strong>'+esc(plate(o.x.vehicleId))+'</strong><small>'+esc(o.x.type)+(o.planned?' · Planifié':'')+'</small></div><div><small>Compteur actuel</small>'+counter(o)+'</div><div><small>Prochaine échéance</small>'+dueText(o)+'</div>'+editButtons('maintenance',o.x.id)+'</div>').join('')||'<div class="empty">Aucune intervention dans cette sélection.</div>';
}
function drawFleet(active){
 const query=normalize($('vehicle-search').value);
 const groups=families.map(()=>[]);
 for(const v of db.vehicles){
  const index=family(v);
  if(normalize([v.plate,v.brand,v.model,v.driver,v.type,families[index]].join(' ')).includes(query))groups[index].push(v);
 }
 filters('family-tabs',[[-1,'Tout le parc',groups.flat().length],...families.map((name,i)=>[i,name,groups[i].length]).filter(([i,,n])=>n||i===familyFilter)],familyFilter);
 const first=new Map();
 for(const o of active)if(!first.has(o.x.vehicleId))first.set(o.x.vehicleId,o);
 $('vehicle-body').innerHTML=groups.map((list,i)=>{
  if(!list.length||(familyFilter!==-1&&familyFilter!==i))return '';
  list.sort((a,b)=>(first.get(a.id)?.s.sort??5)-(first.get(b.id)?.s.sort??5)||String(a.plate).localeCompare(String(b.plate)));
  const urgent=list.filter(v=>first.get(v.id)?.s.sort===0).length;
  return '<tr class="family"><th colspan="7">'+families[i]+' · '+list.length+(urgent?' <em>'+urgent+' en urgence</em>':'')+'</th></tr>'+list.map(x=>{
   const o=first.get(x.id);
   const alert=o?'<button type="button" class="meter" data-follow="'+esc(x.plate)+'">'+pill(o.s)+' '+esc(o.x.type)+'</button>':'Aucun suivi';
   return '<tr><td><strong>'+esc(x.plate||'Sans immatriculation')+'</strong></td><td>'+esc((x.brand||'')+' '+(x.model||x.type||''))+'</td><td>'+esc(x.driver||'—')+'</td><td>'+((x.km===null||x.km===undefined||x.km==='')?'—':nf(x.km)+' km')+'</td><td>'+alert+'</td><td>'+pill({label:x.status||'Actif',color:x.status==='Actif'?'green':'orange'})+'</td><td><div class="table-buttons"><button class="icon-btn" data-edit="vehicle" data-id="'+esc(x.id)+'" title="Modifier véhicule">✎</button><button class="icon-btn" data-mileage="'+esc(x.id)+'" title="Kilométrage">◉</button><button class="icon-btn danger" data-delete="vehicle" data-id="'+esc(x.id)+'" title="Supprimer">♲</button></div></td></tr>';
  }).join('');
 }).join('')||'<tr><td colspan="7">Aucun véhicule trouvé.</td></tr>';
}
$('family-tabs').onclick=e=>{const b=e.target.closest('button');if(b){familyFilter=Number(b.dataset.choice);draw()}};
$('priority-tabs').onclick=e=>{const b=e.target.closest('button');if(b){priorityFilter=b.dataset.choice;draw();$('maintenance-overview').scrollTop=0}};
$('vehicle-body').onclick=e=>{
 const b=e.target.closest('[data-follow]');if(!b)return;
 $('maintenance-search').value=b.dataset.follow;$('maintenance-filter').value='all';draw();switchTab('maintenance');
};

function docStatus(x){
 const expiration=day(x.end), payment=x.paidOn?null:day(x.paymentDue);
 const due=[{d:payment,kind:'Paiement'},{d:expiration,kind:'Document'}].filter(a=>a.d!==null);
 const late=due.find(a=>a.d<=0);
 if(late)return {label:(late.kind==='Paiement'?'Paiement en retard':'Expiré')+(late.d<0?' ('+(-late.d)+' j)':''),color:'red',sort:0};
 const soon=due.find(a=>a.d<=30);
 if(soon)return {label:soon.kind==='Paiement'?'Paiement dans '+soon.d+' j':'Expire dans '+soon.d+' j',color:'orange',sort:1};
 if(!due.length)return {label:'Sans échéance',color:'gray',sort:4};
 return {label:'À jour',color:'green',sort:2}
}
function pill(x){return '<span class="pill '+x.color+'">'+esc(x.label)+'</span>'}
function editButtons(kind,id){const x=esc(id);return '<div class="table-buttons"><button class="icon-btn" data-edit="'+kind+'" data-id="'+x+'" title="Modifier">✎</button><button class="icon-btn danger" data-delete="'+kind+'" data-id="'+x+'" title="Supprimer">♲</button></div>'}
function audit(action,entity,description){db.audit.unshift({id:uuid(),time:new Date().toISOString(),action,entity,description:String(description).slice(0,350)});db.audit=db.audit.slice(0,300)}
function draw(){
 const m=schedule(), active=m.filter(o=>o.s.sort!==4);
 const ds=db.documents.map(x=>({x,s:docStatus(x)})).sort((a,b)=>a.s.sort-b.s.sort||(a.x.paymentDue||a.x.end||'9999').localeCompare(b.x.paymentDue||b.x.end||'9999'));
 const dues=db.documents.filter(x=>x.paymentDue&&!x.paidOn).sort((a,b)=>a.paymentDue.localeCompare(b.paymentDue));
 $('stat-total').textContent=nf(db.vehicles.length);
 $('stat-active').textContent=nf(db.vehicles.filter(x=>x.status==='Actif').length);
 $('stat-maint').textContent=nf(m.filter(x=>x.s.sort<=1).length);
 $('stat-docs').textContent=nf(ds.filter(x=>x.s.sort<=1).length);
 if($('stat-payments'))$('stat-payments').textContent=nf(dues.filter(x=>day(x.paymentDue)<=30).length);
 if($('payments-list'))$('payments-list').innerHTML=dues.length?dues.slice(0,9).map(x=>'<div class="record"><div><div class="record-title">'+esc(x.kind)+' · '+esc(plate(x.vehicleId))+'</div><div class="record-meta">À payer le '+pretty(x.paymentDue)+' · '+money(x.amount)+' FCFA</div></div>'+pill({label:day(x.paymentDue)<=0?'À régler':'Prévu',color:day(x.paymentDue)<=0?'red':'orange'})+'</div>').join(''):'<div class="empty">Aucun paiement à venir renseigné.</div>';
 const record=(item,kind)=>'<div class="record"><div><div class="record-title">'+esc(plate(item.x.vehicleId))+' · '+esc(kind==='maintenance'?item.x.type:item.x.kind)+'</div><div class="record-meta">'+(kind==='maintenance'?'Effectué le '+pretty(item.x.date)+' · '+money(item.x.cost) :'Expiration '+pretty(item.x.end)+(item.x.paymentDue?' · Paiement '+pretty(item.x.paymentDue):'')+(item.x.paidOn?' · Payé':'') )+' &nbsp; '+pill(item.s)+'</div></div><div class="record-actions">'+(kind==='document'&&item.x.fileName?'<button class="icon-btn" data-open-file="'+esc(item.x.id)+'" title="Ouvrir la pièce jointe">📎</button>':'')+'<button class="icon-btn" data-edit="'+kind+'" data-id="'+esc(item.x.id)+'" title="Modifier">✎</button><button class="icon-btn danger" data-delete="'+kind+'" data-id="'+esc(item.x.id)+'" title="Supprimer">♲</button></div></div>';
 drawPriorities(active);
 $('documents-overview').innerHTML=ds.length?ds.slice(0,6).map(x=>record(x,'document')).join(''):'<div class="empty">Aucun document suivi.</div>';
 drawFleet(active);
 const mq=$('maintenance-search').value.toLowerCase().trim(), mf=$('maintenance-filter').value;
 const mm=(mf==='history'?[...m].sort((a,b)=>String(b.x.date).localeCompare(String(a.x.date))):active)
 .filter(o=>normalize(plate(o.x.vehicleId)+' '+o.x.type).includes(normalize(mq))&&(['all','history'].includes(mf)||o.s.sort===['due','upcoming','unknown','ok'].indexOf(mf)));
 $('maintenance-body').innerHTML=mm.map(o=>'<tr class="rank'+o.s.sort+'"><td>'+pill(o.s)+'</td><td><strong>'+esc(plate(o.x.vehicleId))+'</strong><br>'+esc(o.x.type)+'</td><td>'+counter(o)+'</td><td>'+dueText(o)+'</td><td>'+pretty(o.x.date)+'</td><td>'+money(o.x.cost)+'</td><td>'+editButtons('maintenance',o.x.id)+'</td></tr>').join('')||'<tr><td colspan="7" class="empty">Aucune intervention dans cette sélection.</td></tr>';
 const groups={visits:[],insurance:[],licenses:[],other:[]};
 const normalizeKind=x=>String(x||'').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
 function documentCategory(kind){const k=normalizeKind(kind);if(k.includes('visite technique')||k.includes('controle technique'))return 'visits';if(k.includes('assurance'))return 'insurance';if(k.includes('licence')||k.includes('agrement')||k.includes('autorisation transport'))return 'licenses';return 'other'}
 const docQuery=($('document-search')?.value||'').toLowerCase().trim();
 const docFilter=$('document-status')?.value||'all';
 const docMatch=o=>{
   if(docQuery&&!(plate(o.x.vehicleId)+' '+o.x.kind+' '+(o.x.note||'')).toLowerCase().includes(docQuery))return false;
   if(docFilter==='late'&&o.s.sort!==0)return false;
   if(docFilter==='soon'&&o.s.sort!==1)return false;
   if(docFilter==='ok'&&o.s.sort!==2)return false;
   if(docFilter==='missing'&&o.s.sort!==4)return false;
   return true;
 };
 const docRow=o=>'<tr><td><strong>'+esc(plate(o.x.vehicleId))+'</strong></td><td>'+esc(o.x.kind)+'</td><td>'+pretty(o.x.end)+'</td><td>'+pretty(o.x.paymentDue)+'</td><td>'+money(o.x.amount)+' FCFA</td><td>'+(o.x.paidOn?'Payé le '+pretty(o.x.paidOn):'À payer')+'</td><td>'+pill(o.s)+'</td><td>'+(o.x.fileName?'<button class="icon-btn" data-open-file="'+esc(o.x.id)+'" title="Voir le document">📎</button> ':'')+editButtons('document',o.x.id)+'</td></tr>';
 ds.forEach(o=>groups[documentCategory(o.x.kind)].push(o));
 for(const key of ['visits','insurance','licenses','other']){
   const all=groups[key],items=all.filter(docMatch),crit=all.filter(o=>o.s.sort<=1).length;
   const count=$('doc-count-'+key),critical=$('doc-critical-'+key),body=$('doc-body-'+key);
   if(count)count.textContent=all.length+' document'+(all.length>1?'s':'');
   if(critical){critical.hidden=!crit;critical.textContent=crit+' à suivre'}
   if(body)body.innerHTML=items.length?items.map(docRow).join(''):'<tr><td colspan="8"><div class="empty">'+(all.length?'Aucun document ne correspond aux filtres.':'Aucun document enregistré dans cette rubrique.')+'</div></td></tr>';
 }
 if($('doc-global-count'))$('doc-global-count').textContent=ds.length+' document'+(ds.length>1?'s':'')+' suivi'+(ds.length>1?'s':'')+' · '+ds.filter(o=>o.s.sort<=1).length+' échéance(s) à surveiller';
 $('audit-overview').innerHTML=db.audit.length?db.audit.slice(0,25).map(x=>'<div class="audit-entry"><strong>'+esc(x.action)+'</strong> · '+esc(x.description)+'<small>'+new Date(x.time).toLocaleString('fr-FR')+'</small></div>').join(''):'<div class="empty">L’historique apparaît ici après la première modification.</div>';
 drawTab();
}
function drawTab(){
 if($('payment-panel'))$('payment-panel').classList.toggle('hidden',tab!=='overview');
 ['grid-top','middle','bottom'].forEach(id=>$(id).classList.remove('hidden'));
 $('panel-vehicles').classList.remove('hidden');$('panel-audit').classList.remove('hidden');$('panel-maint-list').classList.remove('hidden');$('panel-doc-list').classList.remove('hidden');
 $('middle').style.gridTemplateColumns='';$('bottom').style.gridTemplateColumns='';
 if(tab!=='overview'){
 $('grid-top').classList.add('hidden');$('middle').classList.add('hidden');$('bottom').classList.add('hidden');
 if(tab==='maintenance'){$('bottom').classList.remove('hidden');$('panel-doc-list').classList.add('hidden');$('bottom').style.gridTemplateColumns='1fr'}
 if(tab==='documents'){$('bottom').classList.remove('hidden');$('panel-maint-list').classList.add('hidden');$('bottom').style.gridTemplateColumns='1fr'}
 if(tab==='vehicles'){$('middle').classList.remove('hidden');$('panel-audit').classList.add('hidden');$('middle').style.gridTemplateColumns='1fr'}
 if(tab==='audit'){$('middle').classList.remove('hidden');$('panel-vehicles').classList.add('hidden');$('middle').style.gridTemplateColumns='1fr'}
 }
 document.querySelectorAll('[data-tab]').forEach(x=>x.classList.toggle('active',x.dataset.tab===tab));
}
function switchTab(t){tab=t;drawTab();window.scrollTo({top:0,behavior:'smooth'})}
const textInput=(name,label,value,opts={})=>'<div class="field"><label for="f_'+name+'">'+esc(label)+'</label><input id="f_'+name+'" name="'+name+'" type="'+(opts.type||'text')+'" '+(opts.type==='number'?'min="0" step="1" ':'')+(opts.required?'required ':'')+'value="'+esc(value==null?'':value)+'" placeholder="'+esc(opts.placeholder||'')+'"></div>';
const selectInput=(name,label,value,choices)=>'<div class="field"><label for="f_'+name+'">'+esc(label)+'</label><select id="f_'+name+'" name="'+name+'">'+choices.map(c=>{const a=typeof c==='string'?{value:c,label:c}:c;return '<option value="'+esc(a.value)+'" '+(String(a.value)===String(value)?'selected':'')+'>'+esc(a.label)+'</option>'}).join('')+'</select></div>';
const vehicleChoices=()=>[{value:'',label:'Choisir un véhicule'},...db.vehicles.map(x=>({value:x.id,label:x.plate||x.model||'Sans immatriculation'}))];
function openDrawer(kind,id=null){mode=kind;editingId=id;
 const o=(kind==='mileage'?vehicle(id):id?db[kind==='maintenance'?'maintenances':kind==='document'?'documents':'vehicles'].find(x=>x.id===id):null)||{};
 const preferredKind=kind==='document'&&!id?documentNewKind:null;
 documentNewKind=null;
 $('drawer-title').textContent=kind==='mileage'?'Actualiser le kilométrage':(id?'Modifier ':'Ajouter ')+({maintenance:'un entretien',vehicle:'un véhicule',document:'un document'}[kind]||'');
 $('drawer-hint').textContent=kind==='mileage'?'Sélectionnez un camion et indiquez la valeur réelle de son compteur. Les alertes de vidange se recalculent automatiquement.':'Corrigez librement les informations. Un historique est conservé.';
 let html='';
 if(kind==='maintenance'){html='<label class="urgent-check"><input type="checkbox" name="urgent" '+(o.urgent?'checked':'')+'> Urgent · à maintenir en tête jusqu’au décochage</label>'+selectInput('vehicleId','Véhicule *',o.vehicleId||'',vehicleChoices())+selectInput('type',"Type d’entretien *",o.type||'Vidange',['Vidange','Révision','Freinage','Pneus','Suspension','Filtre','Réparation','Autre'])+'<div class="formgrid">'+textInput('date',"Date de l'intervention *",o.date||iso(),{type:'date',required:true})+textInput('km','Kilométrage au moment',o.km,{type:'number'})+textInput('nextKm','Prochaine échéance (km)',o.nextKm,{type:'number'})+textInput('nextDate','Prochaine date',o.nextDate,{type:'date'})+textInput('cost','Coût total (FCFA)',o.cost,{type:'number'})+textInput('garage','Garage / atelier',o.garage||'')+'</div>'+textArea('note','Observations / pièces changées',o.note);}
 else if(kind==='vehicle'){html='<div class="formgrid">'+textInput('plate','Immatriculation *',o.plate||'',{required:true})+selectInput('type','Type véhicule',o.type||'Tracteur',['Tracteur','Plateau nu','Tautliner','Fourgon','Autre'])+textInput('brand','Marque',o.brand)+textInput('model','Modèle',o.model)+textInput('year','Année',o.year,{type:'number'})+textInput('vin','Numéro de châssis',o.vin)+textInput('km','Kilométrage actuel',o.km,{type:'number'})+textInput('driver','Chauffeur attitré',o.driver)+'</div>'+selectInput('status','Statut',o.status||'Actif',['Actif','En maintenance','Immobilisé','À vendre']);}
 else if(kind==='document'){html=selectInput('vehicleId','Véhicule',o.vehicleId||'',vehicleChoices())+selectInput('kind','Type de document',o.kind||preferredKind||'Assurance',['Assurance','Visite technique','Licence nationale','Licence internationale','Agrément transport','Carte grise','Autre'])+'<div class="formgrid">'+textInput('start','Date de début',o.start,{type:'date'})+textInput('end',"Date d’expiration",o.end,{type:'date'})+textInput('paymentDue','Date du paiement à effectuer',o.paymentDue,{type:'date'})+textInput('amount','Montant à payer (FCFA)',o.amount,{type:'number'})+textInput('paidOn','Date de paiement réalisé',o.paidOn,{type:'date'})+'</div>'+textArea('note','Observations',o.note)+'<div class="field attachment-box"><label for="f_attachment">📎 Joindre le fichier (PDF ou photo)</label><input id="f_attachment" name="attachment" type="file" accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp"><div class="attachment-help">PDF, JPG, PNG ou WEBP · 10 Mo maximum. Stockage local de test.</div>'+(o.fileName?'<div class="attachment-current">📎 '+esc(o.fileName)+' <button type="button" class="btn compact" data-open-file="'+esc(o.id)+'">Ouvrir</button></div><label class="attachment-remove"><input type="checkbox" name="removeAttachment" value="yes"> Retirer le fichier actuel</label>':'')+'</div>';}
 else if(kind==='mileage'){
  html=selectInput('vehicleId','Choisir le camion *',o.id||'',vehicleChoices())
    +'<div id="mileage-current" class="record" aria-live="polite" style="margin:0 0 15px"><strong>'+esc(o.plate||'Aucun camion sélectionné')+'</strong><span class="muted">'+(o.id&&o.km!=null?nf(o.km)+' km actuellement':'Sélectionnez un camion ci-dessus')+'</span></div>'
    +textInput('km','Nouveau kilométrage au compteur *','',{type:'number',required:true,placeholder:'Ex. 405000'})
    +'<p class="subtitle" style="margin:0 0 16px">Ce compteur sert au suivi de la flotte et au calcul des prochaines échéances kilométriques. Il ne crée pas une nouvelle vidange. Pour corriger le kilométrage d’une ancienne vidange, ouvrez plutôt sa fiche dans « Entretiens ».</p>';
}
 $('form-fields').innerHTML=html;
 if(kind==='mileage'&&$('f_km'))$('f_km').disabled=!o.id;
 $('delete-area').innerHTML=(id&&kind!=='mileage')?'<button type="button" class="btn danger" style="width:100%" data-delete="'+kind+'" data-id="'+esc(id)+'">♲ Supprimer cet enregistrement</button>':'';
 $('drawer-overlay').classList.add('show');$('drawer-overlay').setAttribute('aria-hidden','false');setTimeout(()=>{const f=$('form-fields').querySelector('input,select');if(f)f.focus()},30);
}
$('form-fields').addEventListener('change',(event)=>{
 if(mode!=='mileage'||event.target.id!=='f_vehicleId')return;
 const v=vehicle(event.target.value);
 const current=$('mileage-current');
 if(current)current.innerHTML='<strong>'+esc(v?.plate||'Aucun camion sélectionné')+'</strong><span class="muted">'+(v?(v.km==null?'Compteur non renseigné':nf(v.km)+' km actuellement'):'Sélectionnez un camion ci-dessus')+'</span>';
 const input=$('f_km');
 if(input){input.value='';input.disabled=!v}
});
function textArea(name,label,value){return '<div class="field"><label for="f_'+name+'">'+esc(label)+'</label><textarea name="'+name+'" id="f_'+name+'" rows="3" maxlength="500">'+esc(value||'')+'</textarea></div>'}
function closeDrawer(){$('drawer-overlay').classList.remove('show');$('drawer-overlay').setAttribute('aria-hidden','true');mode=null;editingId=null;$('edit-form').reset()}
function field(form,k){return form.get(k)?.toString().trim()||''}
function num(s){if(s==='')return null;let n=Number(s);return Number.isFinite(n)&&n>=0?n:null}
function mark(action,entity,summary,previous){audit(action,entity,summary);persist();draw();closeDrawer();notify(summary,previous)}
function notify(summary,before){if(undoTimeout)clearTimeout(undoTimeout);lastUndo=before;fileUndoRecent=fileUndoPending;fileUndoPending=null;const slot=$('toast-slot');slot.innerHTML='<div class="toast"><span>✓ '+esc(summary)+'</span>'+(before?'<button id="undo-action">Annuler (10 s)</button>':'')+'<button id="close-toast" aria-label="Fermer">✕</button></div>';undoTimeout=setTimeout(()=>{lastUndo=null;const b=$('undo-action');if(b)b.remove()},10000)}
function mutate(kind,old,next){let list=kind==='vehicle'?db.vehicles:kind==='maintenance'?db.maintenances:db.documents;let i=list.findIndex(x=>x.id===next.id);if(i>=0)list[i]=next;else list.push(next)}
$('edit-form').addEventListener('submit',async(e)=>{e.preventDefault();if(!mode)return;const form=new FormData(e.currentTarget),before=JSON.stringify(db),k=mode,id=editingId||uuid();let next;
 if(k==='mileage'){
  let v=vehicle(field(form,'vehicleId')||id),km=num(field(form,'km'));
  if(!v){alert('Sélectionnez d’abord le camion à actualiser.');return}
  if(km===null){alert('Indiquez un kilométrage valide.');return}
  if(v.km!=null&&km===Number(v.km)){alert('Le kilométrage saisi est identique au compteur enregistré.');return}
  if(v.km!=null&&km<Number(v.km)&&!confirm('Ce kilométrage est inférieur à celui actuellement enregistré ('+nf(v.km)+' km). Confirmez-vous une correction ?'))return;
  next={...v,km};
  mutate('vehicle',v,next);
  mark('Kilométrage actualisé','vehicle',v.plate+' : '+(v.km==null?'non renseigné':nf(v.km)+' km')+' → '+nf(km)+' km',before);
  return
}
 if(k==='vehicle'){let plate=field(form,'plate').toUpperCase(),km=num(field(form,'km'));if(!plate){alert("L'immatriculation est obligatoire.");return}if(db.vehicles.some(x=>x.plate===plate&&x.id!==id)){alert('Cette immatriculation existe déjà.');return}let yr=num(field(form,'year'));next={id,plate,type:field(form,'type'),brand:field(form,'brand'),model:field(form,'model'),year:yr,vin:field(form,'vin'),km,driver:field(form,'driver'),status:field(form,'status')};}
 if(k==='maintenance'){if(!field(form,'vehicleId')||!field(form,'type')||!field(form,'date')){alert('Véhicule, type et date sont obligatoires.');return}next={id,urgent:form.has('urgent'),vehicleId:field(form,'vehicleId'),type:field(form,'type'),date:field(form,'date'),km:num(field(form,'km')),nextKm:num(field(form,'nextKm')),nextDate:field(form,'nextDate'),cost:num(field(form,'cost')),garage:field(form,'garage'),note:field(form,'note')};}
 if(k==='document'){if(!field(form,'kind')){alert('Précisez le type de document.');return}let start=field(form,'start'),end=field(form,'end');if(start&&end&&end<start){alert("La date d'expiration précède la date de début.");return}next={id,vehicleId:field(form,'vehicleId'),kind:field(form,'kind'),start,end,paymentDue:field(form,'paymentDue'),amount:num(field(form,'amount')),paidOn:field(form,'paidOn'),note:field(form,'note')};const old=db.documents.find(x=>x.id===id);if(old?.fileName){next.fileName=old.fileName;next.fileType=old.fileType;next.fileSize=old.fileSize;}}
 if(!next)return;
 if(k==='document'){
  const chosen=$('f_attachment')?.files?.[0],remove=form.get('removeAttachment')==='yes';
  if(chosen||remove){
   try{
    const previous=await getFile(id);
    if(chosen){checkFile(chosen);await saveFile(id,{blob:chosen,name:chosen.name,type:chosen.type});next.fileName=chosen.name;next.fileType=chosen.type;next.fileSize=chosen.size;}
    else{await removeFile(id);delete next.fileName;delete next.fileType;delete next.fileSize;}
    fileUndoPending={id,previous};
   }catch(err){alert('Impossible de joindre le document : '+err.message);return}
  }
 }
 mutate(k,null,next);mark(editingId?'Modification':'Création',k,(next.plate||plate(next.vehicleId))+' · '+(next.type||next.kind||'Fiche'),before);
});
function deleteRecord(kind,id){let key=kind==='vehicle'?'vehicles':kind==='maintenance'?'maintenances':'documents';let target=db[key].find(x=>x.id===id);if(!target)return;let related=kind==='vehicle'?db.maintenances.filter(x=>x.vehicleId===id).length+db.documents.filter(x=>x.vehicleId===id).length:0;if(!confirm('Supprimer '+(target.plate||plate(target.vehicleId))+' ?'+(related?' Les '+related+' opérations liées seront aussi supprimées.':'')+'\nVous pourrez annuler pendant 10 secondes.'))return;
 const before=JSON.stringify(db);db[key]=db[key].filter(x=>x.id!==id);if(kind==='vehicle'){db.maintenances=db.maintenances.filter(x=>x.vehicleId!==id);db.documents=db.documents.filter(x=>x.vehicleId!==id)}const docIds=kind==='document'?[id]:kind==='vehicle'?JSON.parse(before).documents.filter(x=>x.vehicleId===id).map(x=>x.id):[];if(docIds.length)setTimeout(()=>docIds.forEach(docId=>{if(!db.documents.some(x=>x.id===docId))removeFile(docId).catch(console.warn)}),11500);mark('Suppression',kind,(target.plate||plate(target.vehicleId))+' : enregistrement supprimé',before);
}
document.addEventListener('click',async(e)=>{const file=e.target.closest('[data-open-file]');if(file){await openFile(file.dataset.openFile);return}const n=e.target.closest('[data-new]');if(n){documentNewKind=n.dataset.kind||null;openDrawer(n.dataset.new);return}const b=e.target.closest('[data-edit]');if(b){openDrawer(b.dataset.edit,b.dataset.id);return}const d=e.target.closest('[data-delete]');if(d){deleteRecord(d.dataset.delete,d.dataset.id);return}const k=e.target.closest('[data-mileage]');if(k){openDrawer('mileage',k.dataset.mileage);return}const t=e.target.closest('[data-tab]');if(t){switchTab(t.dataset.tab);return}const t2=e.target.closest('[data-tab-target]');if(t2){if(t2.dataset.tabTarget==='maintenance'){$('maintenance-filter').value='all';$('maintenance-search').value='';draw()}switchTab(t2.dataset.tabTarget);return}if(e.target.id==='undo-action'&&lastUndo){try{const f=fileUndoRecent;db=JSON.parse(lastUndo);if(f){if(f.previous)await saveFile(f.id,f.previous);else await removeFile(f.id)}persist();draw();notify('Dernière modification annulée',null)}catch(x){alert('Annulation incomplète : '+x.message)}lastUndo=null;fileUndoRecent=null;return}if(e.target.id==='close-toast'){$('toast-slot').innerHTML='';return}});
$('close-drawer').onclick=closeDrawer;$('cancel-drawer').onclick=closeDrawer;$('drawer-overlay').addEventListener('click',(e)=>{if(e.target===$('drawer-overlay'))closeDrawer()});document.addEventListener('keydown',(e)=>{if(e.key==='Escape')closeDrawer()});
$('vehicle-search').oninput=draw;$('maintenance-search').oninput=draw;$('maintenance-filter').onchange=draw;
$('document-search').oninput=draw;
$('document-status').onchange=draw;
function download(name,contents,mime){let a=document.createElement('a');const blob=new Blob([contents],{type:mime});const url=URL.createObjectURL(blob);a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1200)}

function blobAsBase64(blob){return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(Error('Lecture du fichier impossible'));reader.readAsDataURL(blob)})}
function base64AsBlob(s,mime){
 if(typeof s!=='string'||!/^data:(application\/pdf|image\/jpeg|image\/png|image\/webp);base64,/.test(s))throw Error('Format de sauvegarde invalide');
 const raw=atob(s.slice(s.indexOf(',')+1));if(raw.length>FILE_LIMIT)throw Error('Une pièce jointe dépasse 10 Mo');
 const bytes=Uint8Array.from(raw,c=>c.charCodeAt(0));const blob=new Blob([bytes],{type:mime});checkFile(blob);return blob
}

$('export-json').onclick=async()=>{
 const button=$('export-json');button.disabled=true;
 try{
  const backup=dataForExport(db);backup.attachments=[];
  for(const d of db.documents){
   if(!d.fileName)continue;
   const file=await getFile(d.id);
   if(!file?.blob)throw Error('Fichier manquant : '+d.fileName);
   backup.attachments.push({id:d.id,name:file.name,type:file.type,data:await blobAsBase64(file.blob)});
  }
  download('nexis-flotte-sauvegarde-'+iso()+'.json',JSON.stringify(backup),'application/json');
  notify('Sauvegarde créée avec les fichiers joints. Conservez-la en lieu sûr.',null);
 }catch(e){alert('Sauvegarde impossible : '+e.message)}finally{button.disabled=false}
};
$('export-csv').onclick=()=>{const rows=[['Immatriculation','Type','Marque','Modèle','Chauffeur','KM','Statut'],...db.vehicles.map(x=>[x.plate,x.type,x.brand,x.model,x.driver,x.km,x.status])];const q=(v)=>'"'+String(v==null?'':v).replace(/"/g,'""')+'"';download('nexis-flotte-'+iso()+'.csv','\ufeff'+rows.map(row=>row.map(q).join(';')).join('\r\n'),'text/csv;charset=utf-8')};
$('import-json').addEventListener('change',async(e)=>{
 const file=e.target.files?.[0];if(!file)return;
 try{
  if(file.size>50000000)throw Error('Le fichier JSON dépasse 50 Mo.');
  const d=JSON.parse(await file.text());
  const raw=d?.data?.vehicles?d.data:d;
  if(!Array.isArray(raw.vehicles)||!Array.isArray(raw.maintenances)||!Array.isArray(raw.documents))
    throw Error('Fichier invalide : les listes de véhicules, entretiens et documents sont absentes.');
  if(raw.vehicles.length>1000||raw.maintenances.length>10000||raw.documents.length>10000)
    throw Error('Import trop volumineux.');
  const importedIds=new Set();
  for(const row of [...raw.vehicles,...raw.maintenances,...raw.documents]){
    if(!row||typeof row.id!=='string'||!row.id.trim())throw Error('Une fiche du fichier est sans identifiant.');
    if(importedIds.has(row.id))throw Error('Le fichier contient des identifiants répétés.');
    importedIds.add(row.id);
  }
  const hasDemo=db.vehicles.some(v=>String(v.plate).startsWith('DEMO-'));
  const info='Fichier : '+file.name+
    '\n\nVéhicules : '+raw.vehicles.length+' · Entretiens : '+raw.maintenances.length+' · Documents : '+raw.documents.length+
    '\n\nLes fiches déjà enregistrées dans ce navigateur seront conservées. Les doublons seront ignorés. Les données réelles ne seront pas envoyées sur Internet.'+
    (hasDemo?'\n\nAttention : les véhicules de démonstration existent encore. Vous pourrez choisir de les retirer après l’import.':'');
  if(!confirm(info+'\n\nConfirmer l’ajout des données ?'))return;
  const previous=JSON.stringify(db),newDb=JSON.parse(previous),idMap=new Map();
  let addedVehicles=0,addedMaintenance=0,addedDocuments=0,skipped=0;
  const byPlate=new Map(newDb.vehicles.map(v=>[String(v.plate||'').trim().toUpperCase(),v]));
  for(const row of raw.vehicles){
    const name=String(row.plate||'').trim().toUpperCase();
    if(!name)continue;
    const existing=byPlate.get(name);
    if(existing){idMap.set(row.id,existing.id);skipped++;continue}
    const newRow={...row};
    newDb.vehicles.push(newRow);byPlate.set(name,newRow);idMap.set(row.id,newRow.id);addedVehicles++;
  }
  const vehiclePlate=id=>String(newDb.vehicles.find(v=>v.id===id)?.plate||id||'').toUpperCase();
  const maintKeys=new Set(newDb.maintenances.map(m=>[vehiclePlate(m.vehicleId),String(m.type||'').toUpperCase(),m.date||'',m.km??''].join('|')));
  const maintIds=new Set(newDb.maintenances.map(m=>m.id));
  for(const row of raw.maintenances){
    const mapped=idMap.get(row.vehicleId);
    if(!mapped)continue;
    const k=[vehiclePlate(mapped),String(row.type||'').toUpperCase(),row.date||'',row.km??''].join('|');
    if(maintIds.has(row.id)||maintKeys.has(k)){skipped++;continue}
    newDb.maintenances.push({...row,vehicleId:mapped});
    maintKeys.add(k);maintIds.add(row.id);addedMaintenance++;
  }
  const docKeys=new Set(newDb.documents.map(x=>[vehiclePlate(x.vehicleId),String(x.kind||'').toUpperCase(),x.start||'',x.end||''].join('|')));
  const docIds=new Set(newDb.documents.map(x=>x.id));
  for(const row of raw.documents){
    const mapped=row.vehicleId?idMap.get(row.vehicleId):'';
    if(row.vehicleId&&!mapped)continue;
    const k=[vehiclePlate(mapped),String(row.kind||'').toUpperCase(),row.start||'',row.end||''].join('|');
    if(docIds.has(row.id)||docKeys.has(k)){skipped++;continue}
    newDb.documents.push({...row,vehicleId:mapped});
    docKeys.add(k);docIds.add(row.id);addedDocuments++;
  }
  if(hasDemo&&confirm('Les données NEXIS sont prêtes.\n\nSouhaites-tu retirer les véhicules DEMO-001 / DEMO-002 / DEMO-003 et leurs opérations de démonstration ?\n\nClique sur Annuler pour les conserver.')){
    const demoIds=new Set(newDb.vehicles.filter(v=>/^DEMO-\d+$/i.test(String(v.plate||''))).map(v=>v.id));
    newDb.vehicles=newDb.vehicles.filter(v=>!demoIds.has(v.id));
    newDb.maintenances=newDb.maintenances.filter(x=>!demoIds.has(x.vehicleId));
    newDb.documents=newDb.documents.filter(x=>!demoIds.has(x.vehicleId));
  }
  const backupKey='nexis_fleet_preimport_'+new Date().toISOString().replace(/[:.]/g,'-');
  try{localStorage.setItem(backupKey,previous)}catch(e){throw Error('Impossible de sauvegarder les données existantes avant l’import.')}
  try{localStorage.setItem(KEY,JSON.stringify(newDb))}catch(e){throw Error('Stockage local insuffisant pour importer les données.')}
  db=newDb;
  if(Array.isArray(raw.attachments)){
    for(const a of raw.attachments){
      if(!newDb.documents.some(doc=>doc.id===a.id))continue;
      const blob=base64AsBlob(a.data,a.type);
      await saveFile(a.id,{blob,name:a.name,type:a.type});
    }
  }
  audit('Import Excel','backup',file.name+' : '+addedVehicles+' véhicules, '+addedMaintenance+' entretiens, '+addedDocuments+' documents. Doublons ignorés : '+skipped);
  persist();draw();
  alert('Données importées avec succès.\n\n'+addedVehicles+' véhicules ajoutés\n'+addedMaintenance+' interventions ajoutées\n'+addedDocuments+' documents ajoutés\n'+skipped+' doublons conservés sans modification.\n\nConsulte les alertes et confirme les kilométrages incohérents.');
 }catch(err){alert('Import interrompu : '+err.message)}finally{e.target.value=''}
});
let displayedDay=iso();
setInterval(()=>{if(iso()!==displayedDay){displayedDay=iso();draw()}},60000);
draw();
})();
