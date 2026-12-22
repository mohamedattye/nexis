(()=>{
'use strict';
const K='nexis_atelier_stock_v1',FK='nexis_fleet_safe_preview_v1';
const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const id=()=>crypto.randomUUID?crypto.randomUUID():String(Date.now())+Math.random().toString(36).slice(2);
const date=()=>new Date().toISOString().slice(0,10);
const num=(v,neg=false)=>{if(v===null||String(v).trim()==='')return null;const n=Number(String(v).replace(',','.'));if(!Number.isFinite(n)||Math.abs(n)>1e8||(!neg&&n<0))throw Error('Quantité ou prix invalide');return Math.round(n*1000)/1000};
const fmt=n=>new Intl.NumberFormat('fr-FR',{maximumFractionDigits:3}).format(n||0);
const unitFmt=(n,u)=>fmt(n)+' '+u;
const cash=n=>n==null?'—':new Intl.NumberFormat('fr-FR',{maximumFractionDigits:0}).format(n)+' FCFA';
const cats=['Filtre à huile','Filtre à gasoil','Filtre à air','Filtre décanteur','Autre filtre','Huile moteur','Huile boîte / pont','Graisse','Autre'];
const units=['pièce','litre','bidon','cartouche','kg','autre'];
function read(){try{const a=JSON.parse(localStorage.getItem(K));if(Array.isArray(a.items)&&Array.isArray(a.moves))return {...a,audit:Array.isArray(a.audit)?a.audit:[]}}catch(e){}return {items:[],moves:[],audit:[]}}
function fleet(){try{const a=JSON.parse(localStorage.getItem(FK));return {vehicles:Array.isArray(a?.vehicles)?a.vehicles:[],maintenances:Array.isArray(a?.maintenances)?a.maintenances:[]}}catch(e){return {vehicles:[],maintenances:[]}}}
let db=read(),editing=null,previous=null,undoTimer=null;
function stock(itemId,d=db){const i=d.items.find(x=>x.id===itemId);return Math.round((Number(i?.opening||0)+d.moves.filter(m=>m.itemId===itemId).reduce((t,m)=>t+Number(m.delta),0))*1000)/1000}
function inDateOrder(d){return d.moves.slice().sort((a,b)=>a.on.localeCompare(b.on)||a.created.localeCompare(b.created)||a.id.localeCompare(b.id))}
function validate(d){for(const i of d.items){let q=Number(i.opening)||0;if(q<0)throw Error('Stock initial négatif : '+i.name);for(const m of inDateOrder(d).filter(x=>x.itemId===i.id)){q=Math.round((q+Number(m.delta))*1000)/1000;if(q<0)throw Error('Stock insuffisant pour « '+i.name+' » au '+m.on+'. Modifie la date ou la quantité.')}}}
function status(i){let q=stock(i.id);return q===0?{label:'Rupture',color:'red',rank:0}:q<=Number(i.min||0)?{label:'Sous seuil',color:'orange',rank:1}:{label:'Disponible',color:'green',rank:2}}
function label(i){let s=status(i);return '<span class="pill '+s.color+'">'+s.label+'</span>'}
function persist(d,text){validate(d);let old=JSON.stringify(db);d.audit=[{id:id(),at:new Date().toISOString(),text},...(d.audit||[])].slice(0,400);localStorage.setItem(K,JSON.stringify(d));db=d;window.NexisCloud?.changed('stock');render();toast(text,old)}
function toast(message,old){clearTimeout(undoTimer);previous=old;$('stock-toast').innerHTML='<div class="toast"><span>✓ '+esc(message)+'</span>'+(old?'<button id="stock-undo">Annuler (10 s)</button>':'')+'<button id="stock-toast-close">✕</button></div>';undoTimer=setTimeout(()=>{previous=null;const b=$('stock-undo');if(b)b.remove()},10000)}
function itemName(mid){return db.items.find(x=>x.id===mid)?.name||'Article inconnu'}
function plate(vid){return fleet().vehicles.find(x=>x.id===vid)?.plate||'—'}
function download(name,txt,type='application/json'){const b=new Blob([txt],{type}),url=URL.createObjectURL(b),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),30000)}
function csv(rows){return '\ufeff'+rows.map(row=>row.map(v=>'"'+String(v??'').replace(/"/g,'""')+'"').join(';')).join('\r\n')}
function render(){
 const active=db.items.filter(i=>!i.archived),search=$('stock-search').value.toLowerCase().trim(),category=$('stock-category').value,archives=$('stock-show-archive').checked;
 const filtered=db.items.filter(i=>(archives||!i.archived)&&(!category||category===i.category)&&[i.name,i.ref,i.brand,i.location].join(' ').toLowerCase().includes(search)).sort((a,b)=>status(a).rank-status(b).rank||a.name.localeCompare(b.name,'fr'));
 let low=active.filter(i=>status(i).rank<=1);
 let month=date().slice(0,7),monthly=db.moves.filter(m=>m.on.startsWith(month));
 $('stock-count').textContent=fmt(active.length);$('stock-low').textContent=fmt(low.length);$('stock-in').textContent=fmt(monthly.filter(m=>m.kind==='in').length);$('stock-out').textContent=fmt(monthly.filter(m=>m.kind==='out').length);
 $('stock-rows').innerHTML=filtered.map(i=>'<tr><td><strong>'+esc(i.name)+'</strong><div class="minor">'+esc(i.ref||'Référence non renseignée')+(i.brand?' · '+esc(i.brand):'')+'</div></td><td>'+esc(i.category)+'</td><td><strong>'+esc(unitFmt(stock(i.id),i.unit))+'</strong></td><td>'+esc(unitFmt(i.min,i.unit))+'</td><td>'+cash(i.price)+'</td><td>'+label(i)+'</td><td><div class="table-buttons">'+(i.archived?'<button class="icon-btn" data-unarchive="'+i.id+'" title="Réactiver">↺</button>':'<button class="icon-btn" data-move="in" data-for="'+i.id+'" title="Entrée">＋</button><button class="icon-btn" data-move="out" data-for="'+i.id+'" title="Sortie">−</button>')+'<button class="icon-btn" data-edit-item="'+i.id+'" title="Modifier">✎</button><button class="icon-btn danger" data-archive="'+i.id+'" title="Archiver">⌫</button></div></td></tr>').join('')||'<tr><td colspan="7"><div class="empty">Aucune référence. Clique sur « Nouvelle référence » pour ajouter tes filtres ou huiles.</div></td></tr>';
 $('stock-alerts').innerHTML=low.sort((a,b)=>status(a).rank-status(b).rank).slice(0,12).map(i=>'<div class="record"><div><div class="record-title">'+esc(i.name)+'</div><div class="record-meta">'+esc(i.ref||'Sans réf.')+' · '+esc(unitFmt(stock(i.id),i.unit))+' disponible · seuil '+esc(unitFmt(i.min,i.unit))+'</div></div>'+label(i)+'</div>').join('')||'<div class="empty">Aucune alerte. Les références et les seuils apparaîtront ici.</div>';
 const q=$('stock-movement-search').value.toLowerCase().trim();
 const moves=db.moves.slice().sort((a,b)=>b.on.localeCompare(a.on)||b.created.localeCompare(a.created)).filter(m=>[itemName(m.itemId),plate(m.vehicleId),m.note].join(' ').toLowerCase().includes(q));
 $('stock-moves').innerHTML=moves.slice(0,250).map(m=>{let i=db.items.find(x=>x.id===m.itemId);return '<tr><td>'+esc(m.on)+'</td><td>'+esc(m.kind==='in'?'Entrée':m.kind==='out'?'Sortie':'Correction')+'</td><td><strong>'+esc(i?.name||'Article supprimé')+'</strong></td><td>'+esc((m.delta>0?'+':'')+unitFmt(m.delta,i?.unit||''))+'</td><td>'+esc(plate(m.vehicleId))+'</td><td class="ellipsis">'+esc(m.note||'—')+'</td><td><div class="table-buttons"><button class="icon-btn" data-edit-move="'+m.id+'">✎</button><button class="icon-btn danger" data-delete-move="'+m.id+'">⌫</button></div></td></tr>'}).join('')||'<tr><td colspan="7"><div class="empty">Aucun mouvement enregistré.</div></td></tr>';
}
const field=(n,label,v='',type='text',attrs='')=>'<div class="field"><label for="sx_'+n+'">'+esc(label)+'</label><input id="sx_'+n+'" name="'+n+'" type="'+type+'" value="'+esc(v??'')+'" '+attrs+'></div>';
const select=(n,label,opts,v)=>'<div class="field"><label for="sx_'+n+'">'+esc(label)+'</label><select id="sx_'+n+'" name="'+n+'">'+opts.map(o=>{let p=typeof o==='string'?{value:o,label:o}:o;return '<option value="'+esc(p.value)+'" '+(String(p.value)===String(v??'')?'selected':'')+'>'+esc(p.label)+'</option>'}).join('')+'</select></div>';
function open(kind,itemId=''){
 editing={kind,id:itemId};const i=kind==='item'?db.items.find(x=>x.id===itemId):null,m=kind==='move'?db.moves.find(x=>x.id===itemId):null;
 $('stock-form-title').textContent=kind==='item'?(i?'Modifier une référence':'Nouvelle référence'):(m?'Modifier le mouvement':'Entrée, sortie ou correction');
 $('stock-form-hint').textContent=kind==='item'?'Une seule référence par produit et unité.':'Chaque opération met automatiquement à jour le solde disponible.';
 let html;
 if(kind==='item'){
  html=field('name','Désignation *',i?.name,'text','required maxlength="120"')
   +'<div class="formgrid">'+field('ref','Référence (ex. HU 12 008)',i?.ref,'text','maxlength="80"')
   +select('category','Catégorie',cats,i?.category||cats[0])+field('brand','Marque (MANN, MAHLE, Fleetguard...)',i?.brand,'text','maxlength="80"')
   +select('unit','Unité de comptage',units,i?.unit||'pièce')
   +field('opening','Quantité initiale',i?.opening??0,'number','min="0" step="0.001" required '+(i&&db.moves.some(x=>x.itemId===i.id)?'readonly':''))
   +field('min','Seuil d’alerte',i?.min??0,'number','min="0" step="0.001" required')
   +field('price','Prix unitaire (FCFA), facultatif',i?.price,'number','min="0" step="0.01"')
   +field('location','Emplacement',i?.location,'text','maxlength="100"')+'</div>'
   +'<div class="field"><label>Notes / compatibilité véhicules</label><textarea name="note" rows="3" maxlength="600">'+esc(i?.note||'')+'</textarea></div>'
   +'<p class="note">Les unités ne sont pas converties automatiquement : 5 bidons ne signifient pas nécessairement 5 litres.</p>';
 }else{
  if(!db.items.some(x=>!x.archived)){alert('Ajoute d’abord une référence de filtre ou huile.');return}
  const opts=db.items.filter(x=>!x.archived||x.id===m?.itemId).map(x=>({value:x.id,label:x.name+(x.ref?' · '+x.ref:'')}));
  const f=fleet(),vehicles=[{value:'',label:'Sans camion / atelier'},...f.vehicles.map(x=>({value:x.id,label:x.plate+' · '+(x.model||x.type||'')}))];
  const maint=[{value:'',label:'Aucune intervention liée'},...f.maintenances.slice().sort((a,b)=>String(b.date).localeCompare(String(a.date))).slice(0,100).map(x=>({value:x.id,label:(x.date||'')+' · '+(f.vehicles.find(v=>v.id===x.vehicleId)?.plate||'')+' · '+(x.type||'')}))];
  html=select('itemId','Article *',opts,m?.itemId||itemId||opts[0].value)
   +select('kind','Opération',[{value:'in',label:'Entrée en stock'},{value:'out',label:'Sortie / consommation'},{value:'adjust',label:'Correction d’inventaire (+ / −)'}],m?.kind||'in')
   +'<div id="stock-available" class="record"></div><div class="formgrid">'
   +field('on','Date *',m?.on||date(),'date','required')
   +field('qty','Quantité *',m?(m.kind==='adjust'?m.delta:Math.abs(m.delta)):'','number','step="0.001" required')
   +select('vehicleId','Camion concerné',vehicles,m?.vehicleId||'')
   +field('price','Prix unitaire de ce mouvement (FCFA)',m?.price,'number','min="0" step="0.01"')+'</div>'
   +select('maintenanceId','Entretien lié (facultatif)',maint,m?.maintenanceId||'')
   +'<div class="field"><label>Observations / bon de sortie</label><textarea name="note" rows="3" maxlength="600">'+esc(m?.note||'')+'</textarea></div>'
   +'<p class="note">Une sortie diminue le stock et peut être liée à un camion. Une correction d’inventaire accepte une quantité négative pour corriger une erreur.</p>';
 }
 $('stock-fields').innerHTML=html;$('stock-error').textContent='';$('stock-error').classList.add('hidden');
 $('stock-overlay').classList.add('show');$('stock-overlay').setAttribute('aria-hidden','false');
 if(kind==='move')context();
}
function context(){const i=db.items.find(x=>x.id===$('sx_itemId')?.value),box=$('stock-available');if(box)box.innerHTML=i?'<div><strong>'+esc(i.name)+'</strong><div class="minor">Disponible : '+esc(unitFmt(stock(i.id),i.unit))+' · Seuil '+esc(unitFmt(i.min,i.unit))+'</div></div>'+label(i):'';const kind=$('sx_kind')?.value,q=$('sx_qty');if(q){q.min=kind==='adjust'?'':'0';q.placeholder=kind==='adjust'?'Ex. -2 ou +3':'Ex. 2';}}
function close(){$('stock-overlay').classList.remove('show');$('stock-overlay').setAttribute('aria-hidden','true');editing=null}
function error(t){$('stock-error').textContent=t;$('stock-error').classList.remove('hidden')}
function submit(e){e.preventDefault();if(!editing)return;const form=new FormData(e.currentTarget),v=k=>String(form.get(k)??'').trim(),before=JSON.stringify(db),next=JSON.parse(before);
 try{
  if(editing.kind==='item'){
   const old=next.items.find(x=>x.id===editing.id),ref=v('ref').toUpperCase(),unit=v('unit'),category=v('category');
   if(!v('name'))throw Error('Renseigne le nom du produit.');
   if(!units.includes(unit)||!cats.includes(category))throw Error('Unité ou catégorie inconnue.');
   if(ref&&next.items.some(x=>x.ref?.toUpperCase()===ref&&x.id!==editing.id))throw Error('Cette référence existe déjà.');
   const hasMoves=old&&next.moves.some(m=>m.itemId===old.id);
   if(hasMoves&&old.unit!==unit)throw Error('Impossible de changer l’unité après des mouvements : crée une autre référence.');
   const item={id:old?.id||id(),name:v('name'),ref,category,brand:v('brand'),unit,opening:hasMoves?old.opening:num(v('opening')),min:num(v('min')),price:num(v('price')),location:v('location'),note:v('note'),archived:old?.archived||false,created:old?.created||new Date().toISOString()};
   if(old)next.items[next.items.findIndex(x=>x.id===old.id)]=item;else next.items.push(item);
   persist(next,(old?'Référence modifiée : ':'Référence créée : ')+item.name);
  }else{
   const old=next.moves.find(x=>x.id===editing.id),i=next.items.find(x=>x.id===v('itemId')),kind=v('kind');
   if(!i||!['in','out','adjust'].includes(kind))throw Error('Article ou opération non valide.');
   const q=num(v('qty'),kind==='adjust');if(q==null||q===0)throw Error('Indique une quantité différente de zéro.');
   if(kind!=='adjust'&&q<=0)throw Error('Entrées et sorties nécessitent une quantité positive.');
   if(!/^\d{4}-\d{2}-\d{2}$/.test(v('on')))throw Error('Date invalide.');
   const delta=kind==='out'?-q:q;
   const m={id:old?.id||id(),itemId:i.id,kind,delta,on:v('on'),vehicleId:v('vehicleId'),maintenanceId:v('maintenanceId'),price:num(v('price')),note:v('note'),created:old?.created||new Date().toISOString()};
   if(old)next.moves[next.moves.findIndex(x=>x.id===old.id)]=m;else next.moves.push(m);
   persist(next,(old?'Mouvement modifié : ':'Mouvement enregistré : ')+i.name+' '+(delta>0?'+':'')+fmt(delta)+' '+i.unit);
  }
  close();
 }catch(ex){error(ex.message||String(ex))}
}
function delMove(moveId){const m=db.moves.find(x=>x.id===moveId);if(!m)return;if(!confirm('Supprimer ce mouvement ? Le stock sera recalculé et l’opération sera enregistrée dans l’historique.'))return;const n=JSON.parse(JSON.stringify(db));n.moves=n.moves.filter(x=>x.id!==moveId);try{persist(n,'Mouvement supprimé : '+itemName(m.itemId))}catch(e){alert(e.message)}}
function archive(itemId){const i=db.items.find(x=>x.id===itemId);if(!i)return;const n=JSON.parse(JSON.stringify(db)),x=n.items.find(x=>x.id===itemId);if(i.archived){x.archived=false;persist(n,'Référence réactivée : '+i.name);return}const q=stock(itemId);if(!confirm('Archiver « '+i.name+' » ? Son historique reste disponible.'+(q?' Stock restant : '+unitFmt(q,i.unit):'')))return;x.archived=true;persist(n,'Référence archivée : '+i.name)}
function exportJson(){download('NEXIS_Stock_Atelier_'+date()+'.json',JSON.stringify({version:1,exportedAt:new Date().toISOString(),stock:db},null,2))}
function csvExport(history){const rows=history?[['Date','Type','Référence','Article','Variation','Unité','Camion','Entretien','Note'],...db.moves.map(m=>{const i=db.items.find(x=>x.id===m.itemId);return [m.on,m.kind,i?.ref,i?.name,m.delta,i?.unit,plate(m.vehicleId),m.maintenanceId,m.note]})]:[['Référence','Article','Catégorie','Unité','Stock actuel','Stock minimum','Prix unitaire','Marque','Emplacement'],...db.items.filter(x=>!x.archived).map(i=>[i.ref,i.name,i.category,i.unit,stock(i.id),i.min,i.price,i.brand,i.location])];download('NEXIS_Stock_'+(history?'Mouvements':'Articles')+'_'+date()+'.csv',csv(rows),'text/csv;charset=utf-8')}
async function importJson(e){
 const file=e.target.files?.[0];e.target.value='';if(!file)return;
 try{
  if(file.size>3000000)throw Error('Fichier trop volumineux.');
  const raw=JSON.parse(await file.text()),source=raw.stock||raw;
  if(!Array.isArray(source.items)||!Array.isArray(source.moves))throw Error('Fichier de stock NEXIS non reconnu.');
  if(source.items.length>2000||source.moves.length>30000)throw Error('Trop de lignes pour cet import.');
  if(!confirm('Importer ce stock ? Les articles existants seront conservés, et les mouvements reconnus seront ignorés.'))return;
  const next=JSON.parse(JSON.stringify(db));
  const ids=new Set(next.items.map(x=>x.id)),refs=new Map(next.items.filter(x=>x.ref).map(x=>[String(x.ref).trim().toUpperCase(),x.id]));
  const mapping=new Map();let added=0,moves=0,skipped=0;
  for(const i of source.items){
   if(!i||typeof i.id!=='string'||!i.id.trim()||!i.name)continue;
   let match=ids.has(i.id)?i.id:(i.ref?refs.get(String(i.ref).trim().toUpperCase()):null);
   if(match){mapping.set(i.id,match);skipped++;continue}
   if(!units.includes(i.unit)||!cats.includes(i.category))throw Error('Unité ou catégorie non reconnue : '+i.name);
   if(num(i.opening)==null||num(i.min)==null)throw Error('Quantité de stock manquante : '+i.name);
   next.items.push({...i});ids.add(i.id);mapping.set(i.id,i.id);
   if(i.ref)refs.set(String(i.ref).trim().toUpperCase(),i.id);
   added++;
  }
  const mids=new Set(next.moves.map(x=>x.id));
  for(const m of source.moves){
   if(!m||typeof m.id!=='string'||mids.has(m.id))continue;
   const itemId=mapping.get(m.itemId)|| (ids.has(m.itemId)?m.itemId:null);
   if(!itemId){skipped++;continue}
   if(!['in','out','adjust'].includes(m.kind)||typeof m.delta!=='number'||!Number.isFinite(m.delta)||!/^\d{4}-\d{2}-\d{2}$/.test(m.on))throw Error('Mouvement invalide dans le fichier.');
   const copy={...m,itemId};
   next.moves.push(copy);mids.add(m.id);moves++;
  }
  // No current record is overwritten; check every historical balance before saving.
  persist(next,'Import : '+added+' produits, '+moves+' mouvements ('+skipped+' déjà présents / ignorés)');
  alert(added+' références et '+moves+' mouvements ajoutés. '+skipped+' entrées déjà présentes ou ignorées.');
 }catch(err){alert('Import refusé : '+(err?.message||String(err)))}
}
document.addEventListener('click',e=>{
 if(e.target.id==='stock-undo'&&previous){try{localStorage.setItem(K,previous);db=JSON.parse(previous);window.NexisCloud?.changed('stock');render();toast('Modification annulée',null)}catch(err){alert(err.message)}return}
 if(e.target.id==='stock-toast-close'){$('stock-toast').innerHTML='';return}
 const q=e.target.closest('[data-stock-new]');if(q){open(q.dataset.stockNew);return}
 const item=e.target.closest('[data-edit-item]');if(item){open('item',item.dataset.editItem);return}
 const move=e.target.closest('[data-move]');if(move){open('move','');$('sx_itemId').value=move.dataset.for;$('sx_kind').value=move.dataset.move;context();return}
 const me=e.target.closest('[data-edit-move]');if(me){open('move',me.dataset.editMove);return}
 const md=e.target.closest('[data-delete-move]');if(md){delMove(md.dataset.deleteMove);return}
 const a=e.target.closest('[data-archive]');if(a){archive(a.dataset.archive);return}
 const u=e.target.closest('[data-unarchive]');if(u){archive(u.dataset.unarchive);return}
});
$('stock-form').addEventListener('submit',submit);
$('stock-form').addEventListener('change',e=>{if(['sx_itemId','sx_kind'].includes(e.target.id))context()});
$('stock-close').onclick=close;$('stock-cancel').onclick=close;
$('stock-overlay').addEventListener('click',e=>{if(e.target===$('stock-overlay'))close()});
document.addEventListener('keydown',e=>{if(e.key==='Escape')close()});
$('stock-search').oninput=render;$('stock-category').onchange=render;$('stock-show-archive').onchange=render;$('stock-movement-search').oninput=render;
$('stock-export-json').onclick=exportJson;$('stock-import-json').onchange=importJson;$('stock-export-csv').onclick=()=>csvExport(false);$('stock-export-ledger').onclick=()=>csvExport(true);
render();
})();