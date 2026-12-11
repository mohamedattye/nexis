(() => {
'use strict';
const PROJECT='https://ifspadsghwizzjofcscf.supabase.co';
const PUBKEY='sb_publishable_XN7xuh4te5IypVwI0UySvg_A9qCUlTK';
const $=id=>document.getElementById(id);
const safe=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;','\'':'&#39;'}[c]));
const fmt=n=>new Intl.NumberFormat('fr-FR',{maximumFractionDigits:0}).format(Number(n)||0);
const today=()=>new Date().toISOString().slice(0,10);
const displayDate=s=>s?new Date(s+'T12:00:00Z').toLocaleDateString('fr-FR'):'—';
const dd=s=>{if(!s)return null;let d=Date.parse(s+'T12:00:00Z');return Number.isFinite(d)?Math.round((d-Date.parse(today()+'T12:00:00Z'))/86400000):null};
const pill=(value,color='gray')=>'<span class="pill '+color+'">'+safe(value)+'</span>';
const client=window.supabase?.createClient(PROJECT,PUBKEY,{auth:{autoRefreshToken:true,persistSession:true,detectSessionInUrl:true}});
let user=null,role=null,state={vehicles:[],maintenances:[],documents:[],audit:[]},currentTab='dashboard',edit=null,isWorking=false;
function show(id){['loading','auth','no-access'].forEach(k=>$(k).classList.add('hidden'));$('workspace').classList.remove('show');if(id==='workspace')$('workspace').classList.add('show');else $(id).classList.remove('hidden');}
function errBox(id,message){const el=$(id);el.textContent=message;el.classList.toggle('hidden',!message);}
function alertMsg(message,isError=false){const t=$('toast-slot');t.innerHTML='<div class="toast" style="background:'+(isError?'#9c2636':'#0f5f42')+'"><span>'+safe(message)+'</span><button id="dismiss-toast" type="button">✕</button></div>';setTimeout(()=>{if(t.querySelector('.toast'))t.innerHTML=''},6500);}
function requiredWrite(){if(role==='viewer'){alertMsg('Accès consultation : modification non autorisée.',true);return false}return true;}
async function loadSession(){
 if(!client){show('auth');errBox('auth-error','Erreur : bibliothèque Supabase indisponible. Actualisez la page.');return}
 const {data,error}=await client.auth.getUser();user=error?null:data.user;
 if(!user){role=null;show('auth');return}
 const {data:access,error:accessError}=await client.from('nexis_fleet_access').select('role').eq('user_id',user.id).maybeSingle();
 if(accessError){show('auth');errBox('auth-error','Impossible de vérifier les droits : '+accessError.message);return}
 if(!access){role=null;$('pending-email').textContent='Compte : '+user.email+' · Identifiant : '+user.id;show('no-access');return}
 role=access.role;$('role').textContent=role==='admin'?'Administrateur':role==='operator'?'Direction opérationnelle':'Consultation';
 document.querySelectorAll('.write-action').forEach(b=>b.classList.toggle('hidden',role==='viewer'));if($('import-label'))$('import-label').classList.toggle('hidden',role!=='admin');
 show('workspace');
 await refresh();
}
async function refresh(){
 if(!role)return;
 const sources=[['vehicles','nexis_fleet_vehicles','*'],['maintenances','nexis_fleet_maintenance','*'],['documents','nexis_fleet_documents','*'],['audit','nexis_fleet_audit','id,entity,record_id,operation,actor_id,changed_at,old_data,new_data']];
 const results=await Promise.all(sources.map(async([key,table,select])=>{
 const q=client.from(table).select(select);
 const res=key==='audit'?await q.order('changed_at',{ascending:false}).limit(100):await q;
 return {key,...res};
 }));
 const failed=results.find(r=>r.error);
 if(failed){alertMsg('Erreur de chargement ('+failed.key+') : '+failed.error.message,true);return}
 for(const item of results)state[item.key]=item.data||[];
 render();
}
function vehicle(id){return state.vehicles.find(x=>x.id===id)}
function plate(id){return vehicle(id)?.plate||'Parc général'}
function statusMaintenance(m){
 const v=vehicle(m.vehicle_id), km=(m.next_due_km!=null&&v?.odometer_km!=null)?Number(m.next_due_km)-Number(v.odometer_km):null,d=dd(m.next_due_on);
 if((km!==null&&km<=0)||(d!==null&&d<=0))return {text:'À traiter',color:'red',rank:0,detail:km!==null&&km<=0?'Dépassé de '+fmt(-km)+' km':'Échéance passée'};
 if((km!==null&&km<=3000)||(d!==null&&d<=30))return {text:'Bientôt',color:'orange',rank:1,detail:km!==null&&km<=3000?'Dans '+fmt(km)+' km':'Dans '+d+' jours'};
 if(m.next_due_km!=null||m.next_due_on)return {text:'À jour',color:'green',rank:2,detail:'Échéance suivie'};
 return {text:'Réalisé',color:'gray',rank:3,detail:'Sans prochaine échéance'}
}
function docStatus(d){
 let e=dd(d.expires_on),p=d.paid_on?null:dd(d.payment_due_on);
 const items=[{kind:'expire',day:e},{kind:'pay',day:p}].filter(x=>x.day!==null);
 const critical=items.find(x=>x.day<=0),near=items.find(x=>x.day<=30);
 if(critical)return {text:critical.kind==='pay'?'Paiement en retard':'Document expiré',color:'red',rank:0};
 if(near)return {text:near.kind==='pay'?'Paiement proche':'Expiration proche',color:'orange',rank:1};
 if(!items.length)return {text:'À renseigner',color:'gray',rank:3};
 return {text:'À jour',color:'green',rank:2}
}
function actions(table,id,allowDelete=true){return '<div class="inline-actions"><button class="icon-btn" data-edit="'+table+'" data-id="'+id+'" title="Modifier">✎</button>'+(allowDelete?'<button class="icon-btn danger" data-delete="'+table+'" data-id="'+id+'" title="Supprimer">⌫</button>':'')+'</div>'}
function filteredVehicles(){let q=$('vehicle-search').value.toLowerCase().trim();return state.vehicles.filter(v=>!v.archived_at&&(v.plate+' '+v.brand+' '+v.model+' '+v.driver_name).toLowerCase().includes(q)).sort((a,b)=>a.plate.localeCompare(b.plate))}
function render(){
 const vs=state.vehicles.filter(v=>!v.archived_at),ms=state.maintenances.slice().sort((a,b)=>(b.performed_on||'').localeCompare(a.performed_on||'')||(b.created_at||'').localeCompare(a.created_at||'')),docs=state.documents.slice().sort((a,b)=>(a.payment_due_on||a.expires_on||'9999').localeCompare(b.payment_due_on||b.expires_on||'9999'));
 $('kpi-vehicles').textContent=fmt(vs.length);
 $('kpi-active').textContent=fmt(vs.filter(v=>v.status==='Actif').length);
 $('kpi-maintenance').textContent=fmt(ms.filter(m=>statusMaintenance(m).rank<=1).length);
 $('kpi-deadlines').textContent=fmt(docs.filter(d=>docStatus(d).rank<=1).length);
 const summary=m=>{let s=statusMaintenance(m);return '<div class="record"><div><div class="record-title">'+safe(plate(m.vehicle_id))+' · '+safe(m.kind)+'</div><div class="record-meta">Effectué le '+displayDate(m.performed_on)+' · '+fmt(m.cost_fcfa)+' FCFA · '+pill(s.text,s.color)+'</div></div>'+ (role==='viewer'?'':'<button class="icon-btn" data-edit="maintenance" data-id="'+m.id+'">✎</button>')+'</div>'};
 $('maintenance-latest').innerHTML=ms.length?ms.slice(0,7).map(summary).join(''):'<div class="empty">Aucun entretien enregistré. Ajoutez le premier entretien.</div>';
 let alerts=[];
 for(const d of docs){let s=docStatus(d);if(s.rank>1)continue;let expired=dd(d.expires_on),payment=d.paid_on?null:dd(d.payment_due_on);if(payment!==null&&payment<=30)alerts.push({title:'Paiement · '+d.kind,text:plate(d.vehicle_id)+' · '+(payment<0?'Retard '+(-payment)+' j':'Dans '+payment+' j'),rank:payment<=0?0:1});if(expired!==null&&expired<=30)alerts.push({title:'Expiration · '+d.kind,text:plate(d.vehicle_id)+' · '+(expired<0?'Expiré '+(-expired)+' j':'Dans '+expired+' j'),rank:expired<=0?0:1})}
 for(const m of ms){const s=statusMaintenance(m);if(s.rank<=1)alerts.push({title:'Entretien · '+m.kind,text:plate(m.vehicle_id)+' · '+s.detail,rank:s.rank})}
 alerts.sort((a,b)=>a.rank-b.rank);
 $('alerts').innerHTML=alerts.length?alerts.slice(0,12).map(a=>'<div class="record"><div><strong>'+safe(a.title)+'</strong><p>'+safe(a.text)+'</p></div>'+pill(a.rank===0?'Urgent':'Bientôt',a.rank===0?'red':'orange')+'</div>').join(''):'<div class="empty">Aucune échéance critique connue.</div>';
 const payments=docs.filter(d=>d.payment_due_on&&!d.paid_on).sort((a,b)=>a.payment_due_on.localeCompare(b.payment_due_on));
 $('payments').innerHTML=payments.length?payments.slice(0,7).map(d=>'<div class="statusline"><div><strong>'+safe(d.kind)+' · '+safe(plate(d.vehicle_id))+'</strong><p class="minor">À payer le '+displayDate(d.payment_due_on)+' · '+fmt(d.amount_fcfa)+' FCFA</p></div>'+pill(dd(d.payment_due_on)<=0?'À régler':'À venir',dd(d.payment_due_on)<=0?'red':'orange')+'</div>').join(''):'<div class="empty">Aucune échéance de paiement renseignée.</div>';
 $('fleet-overview').innerHTML=vs.length?vs.slice(0,9).map(v=>'<div class="statusline"><div><strong>'+safe(v.plate)+' · '+safe([v.brand,v.model].filter(Boolean).join(' '))+'</strong><p class="minor">'+safe(v.driver_name||'Sans chauffeur')+' · '+(v.odometer_km==null?'Kilométrage non renseigné':fmt(v.odometer_km)+' km')+'</p></div>'+pill(v.status,v.status==='Actif'?'green':'orange')+'</div>').join(''):'<div class="empty">La flotte sera disponible après l’import initial.</div>';
 const mquery=$('maintenance-search').value.toLowerCase().trim();
 const filteredMs=ms.filter(m=>(plate(m.vehicle_id)+' '+m.kind).toLowerCase().includes(mquery));
 $('maintenance-rows').innerHTML=filteredMs.length?filteredMs.map(m=>{let s=statusMaintenance(m);return '<tr><td><strong>'+safe(plate(m.vehicle_id))+'</strong></td><td>'+safe(m.kind)+'</td><td>'+displayDate(m.performed_on)+'</td><td>'+(m.performed_km==null?'—':fmt(m.performed_km)+' km')+'</td><td>'+(m.next_due_km==null?'':fmt(m.next_due_km)+' km')+' '+displayDate(m.next_due_on)+'</td><td>'+fmt(m.cost_fcfa)+' FCFA</td><td>'+pill(s.text,s.color)+'</td><td>'+(role==='viewer'?'—':actions('maintenance',m.id))+'</td></tr>'}).join(''):'<tr><td colspan="8"><div class="empty">Aucune intervention.</div></td></tr>';
 $('document-rows').innerHTML=docs.length?docs.map(d=>{const s=docStatus(d);return '<tr><td><strong>'+safe(plate(d.vehicle_id))+'</strong></td><td>'+safe(d.kind)+' '+pill(s.text,s.color)+'</td><td>'+displayDate(d.expires_on)+'</td><td>'+displayDate(d.payment_due_on)+'</td><td>'+fmt(d.amount_fcfa)+' FCFA</td><td>'+(d.paid_on?pill('Payé le '+displayDate(d.paid_on),'green'):pill('Non payé','orange'))+'</td><td>'+(d.file_path?'<button class="btn compact" data-file="'+safe(d.id)+'">📎 Ouvrir</button>':'—')+'</td><td>'+(role==='viewer'?'—':actions('document',d.id))+'</td></tr>'}).join(''):'<tr><td colspan="8"><div class="empty">Aucun document suivi.</div></td></tr>';
 let vlist=filteredVehicles();
 $('vehicle-rows').innerHTML=vlist.length?vlist.map(v=>'<tr><td><strong>'+safe(v.plate)+'</strong></td><td>'+safe([v.brand,v.model].filter(Boolean).join(' ')||v.vehicle_type)+'</td><td>'+safe(v.driver_name||'—')+'</td><td>'+(v.odometer_km==null?'—':fmt(v.odometer_km)+' km')+'</td><td>'+pill(v.status,v.status==='Actif'?'green':'orange')+'</td><td>'+(role==='viewer'?'—':'<div class="inline-actions"><button class="icon-btn" data-edit="vehicle" data-id="'+v.id+'">✎</button><button class="icon-btn" data-odometer="'+v.id+'" title="Actualiser compteur">◉</button></div>')+'</td></tr>').join(''):'<tr><td colspan="6"><div class="empty">Aucun véhicule.</div></td></tr>';
 $('audit-rows').innerHTML=state.audit.length?state.audit.map(a=>'<div class="audit-entry"><strong>'+safe(a.operation)+' · '+safe(a.entity)+'</strong><small>'+new Date(a.changed_at).toLocaleString('fr-FR')+' · '+safe(a.actor_id||'système')+'</small></div>').join(''):'<div class="empty">Aucune modification enregistrée.</div>';
 tab(currentTab);
}
function tab(t){currentTab=t;['dashboard','maintenance','documents','vehicles','audit'].forEach(k=>{const id=k==='dashboard'?'dashboard':k+'-tab';$(id).classList.toggle('hidden',t!==k)});document.querySelectorAll('[data-tab]').forEach(b=>b.classList.toggle('active',b.dataset.tab===t))}
const input=(key,label,value='',type='text',extra='')=>'<div class="doc-field"><label for="i_'+key+'">'+safe(label)+'</label><input id="i_'+key+'" name="'+key+'" type="'+type+'" value="'+safe(value??'')+'" '+extra+'></div>';
const dropdown=(key,label,value='',options=[])=>'<div class="doc-field"><label for="i_'+key+'">'+safe(label)+'</label><select id="i_'+key+'" name="'+key+'">'+options.map(o=>{const p=typeof o==='string'?{id:o,text:o}:o;return '<option value="'+safe(p.id)+'" '+(String(value)===String(p.id)?'selected':'')+'>'+safe(p.text)+'</option>'}).join('')+'</select></div>';
const textArea=(key,label,value='')=>'<div class="doc-field"><label for="i_'+key+'">'+safe(label)+'</label><textarea id="i_'+key+'" name="'+key+'" rows="3" maxlength="1000">'+safe(value)+'</textarea></div>';
const vehicleChoices=()=>[{id:'',text:'Choisir un véhicule'},...state.vehicles.filter(v=>!v.archived_at).sort((a,b)=>a.plate.localeCompare(b.plate)).map(v=>({id:v.id,text:v.plate+' · '+(v.model||v.vehicle_type)}))];
function editor(kind,id=null){if(!requiredWrite())return;let list=kind==='vehicle'?state.vehicles:kind==='maintenance'?state.maintenances:kind==='document'?state.documents:[],o=kind==='odometer'?vehicle(id):list.find(r=>r.id===id);edit={kind,id};let content='';
 const titles={vehicle:'Véhicule',maintenance:'Entretien',document:'Document et paiement',odometer:'Compteur kilométrique'};
 $('drawer-title').textContent=(id?'Modifier ':'Ajouter ')+titles[kind];$('drawer-desc').textContent='Chaque correction est conservée dans l’historique.';
 if(kind==='vehicle')content='<div class="form-two">'+input('plate','Immatriculation *',o?.plate||'','text','required')+dropdown('vehicle_type','Type véhicule',o?.vehicle_type||'Tracteur',['Tracteur','Plateau nu','Tautliner','Fourgon','Porte-conteneur','Autre'])+input('brand','Marque',o?.brand)+input('model','Modèle',o?.model)+input('model_year','Année',o?.model_year,'number','min="1900" max="2100"')+input('vin','Numéro de châssis',o?.vin)+input('odometer_km','Kilométrage actuel',o?.odometer_km,'number','min="0"')+input('driver_name','Chauffeur attitré',o?.driver_name)+'</div>'+dropdown('status','État du camion',o?.status||'Actif',['Actif','En maintenance','Immobilisé','À vendre']);
 if(kind==='maintenance')content=dropdown('vehicle_id','Véhicule *',o?.vehicle_id,vehicleChoices())+dropdown('kind','Type entretien',o?.kind||'Vidange',['Vidange','Révision','Freinage','Pneus','Suspension','Filtres','Réparation','Autre'])+'<div class="form-two">'+input('performed_on','Date effectuée *',o?.performed_on||today(),'date','required')+input('performed_km','Km au moment de l’entretien',o?.performed_km,'number','min="0"')+input('next_due_on','Prochaine date à respecter',o?.next_due_on,'date')+input('next_due_km','Prochain seuil kilométrique',o?.next_due_km,'number','min="0"')+input('cost_fcfa','Coût FCFA',o?.cost_fcfa??0,'number','min="0"')+input('garage','Garage / atelier',o?.garage)+'</div>'+textArea('notes','Observations / pièces remplacées',o?.notes);
 if(kind==='document')content=dropdown('vehicle_id','Véhicule (facultatif si agrément global)',o?.vehicle_id,vehicleChoices())+dropdown('kind','Document *',o?.kind||'Assurance',['Assurance','Visite technique','Licence nationale','Licence internationale','Agrément transport','Carte grise','Autorisation','Autre'])+'<div class="form-two">'+input('valid_from','Début validité',o?.valid_from,'date')+input('expires_on','Date expiration',o?.expires_on,'date')+input('payment_due_on','Date du paiement à effectuer',o?.payment_due_on,'date')+input('amount_fcfa','Montant à payer (FCFA)',o?.amount_fcfa,'number','min="0"')+input('paid_on','Date de paiement effectué',o?.paid_on,'date')+'</div>'+textArea('notes','Référence / observations',o?.notes)+'<div class="doc-field uploadbox"><label for="i_file">📎 Pièce jointe PDF ou photo</label><input type="file" id="i_file" name="file" accept=".pdf,.png,.jpg,.jpeg,.webp,application/pdf,image/jpeg,image/png,image/webp"><small>10 Mo maximum · Fichier conservé dans un espace Supabase privé.</small>'+(o?.file_path?'<button type="button" class="btn compact" data-file="'+safe(o.id)+'">Ouvrir le fichier actuel</button>':'')+'</div>';
 if(kind==='odometer')content=dropdown('vehicle_id','Camion à actualiser *',o?.id,vehicleChoices())+'<div class="warning" id="odometer-current">Sélectionnez un véhicule pour consulter le compteur enregistré.</div>'+input('odometer_km','Nouveau kilométrage au compteur *','', 'number','min="0" required')+'<p class="note">Ce relevé actualise les alertes de vidange et de révision. Il ne crée pas d’entretien. Pour corriger le kilométrage historique d’une vidange, modifiez cette intervention dans l’onglet « Entretiens ».</p>';
 $('fields').innerHTML=content;errBox('form-error','');
 if(kind==='odometer'){const select=$('i_vehicle_id');select.addEventListener('change',updateOdometerContext);updateOdometerContext()}
 $('overlay').classList.add('show');$('overlay').setAttribute('aria-hidden','false');
}
function updateOdometerContext(){let v=vehicle($('i_vehicle_id').value);$('odometer-current').textContent=v?(v.plate+' · '+(v.odometer_km==null?'Compteur non renseigné':fmt(v.odometer_km)+' km actuellement')):'Choisissez un camion';$('i_odometer_km').value='';$('i_odometer_km').disabled=!v}
function close(){edit=null;$('overlay').classList.remove('show');$('overlay').setAttribute('aria-hidden','true')}
function str(f,k){const x=f.get(k);return typeof x==='string'?x.trim():''}
function positive(f,k){let x=str(f,k);if(!x)return null;const n=Number(x);if(!Number.isFinite(n)||n<0)throw Error(k+' doit être un montant ou un kilométrage positif');return n}
const dateOrNull=(f,k)=>str(f,k)||null;
function toRow(f,k){
 if(k==='vehicle')return {plate:str(f,'plate').toUpperCase(),vehicle_type:str(f,'vehicle_type'),brand:str(f,'brand')||null,model:str(f,'model')||null,model_year:positive(f,'model_year'),vin:str(f,'vin')||null,odometer_km:positive(f,'odometer_km'),driver_name:str(f,'driver_name')||null,status:str(f,'status')};
 if(k==='maintenance')return {vehicle_id:str(f,'vehicle_id'),kind:str(f,'kind'),performed_on:dateOrNull(f,'performed_on'),performed_km:positive(f,'performed_km'),next_due_on:dateOrNull(f,'next_due_on'),next_due_km:positive(f,'next_due_km'),cost_fcfa:positive(f,'cost_fcfa')??0,garage:str(f,'garage')||null,notes:str(f,'notes')||null};
 if(k==='document')return {vehicle_id:str(f,'vehicle_id')||null,kind:str(f,'kind'),valid_from:dateOrNull(f,'valid_from'),expires_on:dateOrNull(f,'expires_on'),payment_due_on:dateOrNull(f,'payment_due_on'),amount_fcfa:positive(f,'amount_fcfa'),paid_on:dateOrNull(f,'paid_on'),notes:str(f,'notes')||null};
 return {};
}
async function save(e){e.preventDefault();if(!edit||isWorking||!requiredWrite())return;isWorking=true;$('save').disabled=true;errBox('form-error','');
 const {kind,id}=edit,f=new FormData(e.target);
 try{
  if(kind==='odometer'){
   const v=vehicle(str(f,'vehicle_id')),km=positive(f,'odometer_km');
   if(!v||km===null)throw Error('Sélectionnez un camion et saisissez son nouveau kilométrage.');
   if(v.odometer_km!=null&&km<v.odometer_km&&!confirm('Le nouveau compteur est inférieur à la valeur précédente ('+fmt(v.odometer_km)+' km). Voulez-vous vraiment corriger ?'))return;
   const res=await client.from('nexis_fleet_vehicles').update({odometer_km:km,updated_at:new Date().toISOString()}).eq('id',v.id).select('id');
   if(res.error)throw res.error;if(!res.data?.length)throw Error('Modification non autorisée ou enregistrement indisponible.');
  }else{
   const table={vehicle:'nexis_fleet_vehicles',maintenance:'nexis_fleet_maintenance',document:'nexis_fleet_documents'}[kind],row=toRow(f,kind);
   if(kind==='vehicle'&&!row.plate)throw Error("L'immatriculation est obligatoire.");
   if(kind==='maintenance'&&(!row.vehicle_id||!row.performed_on))throw Error('Camion et date d’entretien obligatoires.');
   if(kind==='document'&&row.valid_from&&row.expires_on&&row.expires_on<row.valid_from)throw Error("La date d'expiration doit être postérieure au début de validité.");
   const now=new Date().toISOString();row.updated_at=now;
   const res=id?await client.from(table).update(row).eq('id',id).select('*').single():await client.from(table).insert(row).select('*').single();
   if(res.error)throw res.error;
   if(kind==='document'){
    const file=$('i_file')?.files?.[0];
    if(file){
     if(file.size>10485760||!['application/pdf','image/jpeg','image/png','image/webp'].includes(file.type))throw Error('Le document doit être un PDF ou une photo de 10 Mo maximum.');
     const path=res.data.id+'/'+crypto.randomUUID()+'-'+file.name.replace(/[^a-zA-Z0-9._-]/g,'_');
     const upload=await client.storage.from('nexis-fleet-private').upload(path,file,{contentType:file.type,upsert:false});
     if(upload.error)throw Error('Fiche enregistrée, mais fichier non transmis : '+upload.error.message);
     const change=await client.from(table).update({file_path:path,file_name:file.name,updated_at:new Date().toISOString()}).eq('id',res.data.id);
     if(change.error)throw Error('Document transmis, mais non lié à la fiche : '+change.error.message);
    }
   }
  }
  close();await refresh();alertMsg('Modification enregistrée dans le suivi NEXIS.');
 }catch(ex){errBox('form-error',ex.message||String(ex))}finally{isWorking=false;$('save').disabled=false}
}
async function removeRecord(kind,id){if(!requiredWrite())return;const table=kind==='maintenance'?'nexis_fleet_maintenance':'nexis_fleet_documents',o=state[kind==='maintenance'?'maintenances':'documents'].find(x=>x.id===id);if(!o)return;
 if(!confirm('Supprimer '+o.kind+' pour '+plate(o.vehicle_id)+' ? L’historique de suppression sera conservé.'))return;
 const res=await client.from(table).delete().eq('id',id).select('id');
 if(res.error||!res.data?.length){alertMsg('Suppression impossible : '+(res.error?.message||'droits insuffisants'),true);return}
 await refresh();alertMsg('Enregistrement supprimé et historisé.');
}
async function openDocument(id){
 const d=state.documents.find(x=>x.id===id);if(!d?.file_path)return;
 const tab=window.open('','_blank');if(tab)tab.opener=null;
 const {data,error}=await client.storage.from('nexis-fleet-private').createSignedUrl(d.file_path,60);
 if(error){if(tab)tab.close();alertMsg('Ouverture du document impossible : '+error.message,true);return}
 if(tab)tab.location.href=data.signedUrl;else window.location.href=data.signedUrl;
}
document.addEventListener('click',async e=>{
 if(e.target.id==='dismiss-toast'){$('toast-slot').innerHTML='';return}
 const t=e.target.closest('[data-tab]');if(t){tab(t.dataset.tab);return}
 const g=e.target.closest('[data-goto]');if(g){tab(g.dataset.goto);window.scrollTo({top:0,behavior:'smooth'});return}
 const c=e.target.closest('[data-create]');if(c){editor(c.dataset.create);return}
 const editButton=e.target.closest('[data-edit]');if(editButton){editor(editButton.dataset.edit,editButton.dataset.id);return}
 const od=e.target.closest('[data-odometer]');if(od){editor('odometer',od.dataset.odometer);return}
 const del=e.target.closest('[data-delete]');if(del){await removeRecord(del.dataset.delete,del.dataset.id);return}
 const file=e.target.closest('[data-file]');if(file){await openDocument(file.dataset.file);return}
});
$('editor').addEventListener('submit',save);
$('close').addEventListener('click',close);$('cancel').addEventListener('click',close);
$('overlay').addEventListener('click',e=>{if(e.target===$('overlay'))close()});
document.addEventListener('keydown',e=>{if(e.key==='Escape')close()});
$('vehicle-search').addEventListener('input',()=>role&&render());
$('maintenance-search').addEventListener('input',()=>role&&render());
$('refresh').addEventListener('click',refresh);

/* Excel-to-NEXIS import: admin only, never overwrite operational corrections. */
async function importFleetBackup(evt) {
 const file=evt.target.files?.[0];evt.target.value='';
 if(!file)return;
 if(role!=='admin'){alertMsg("Import réservé à l'administrateur NEXIS.",true);return}
 if(file.size>3000000){alertMsg('Le fichier JSON est trop volumineux.',true);return}
 let payload;
 try{payload=JSON.parse(await file.text())}catch(e){alertMsg('JSON non valide : '+e.message,true);return}
 if(!payload||!Array.isArray(payload.vehicles)||!Array.isArray(payload.maintenances)||!Array.isArray(payload.documents)){alertMsg('Format attendu : véhicules, entretiens et documents issus du suivi NEXIS.',true);return}
 if(payload.vehicles.length>250||payload.maintenances.length>10000||payload.documents.length>10000){alertMsg('Fichier trop volumineux pour cet import initial.',true);return}
 const message="Importer les données du suivi Excel dans les tables NEXIS sécurisées ?\n\nLes plaques existantes seront réutilisées, aucune fiche existante ne sera écrasée, et les interventions déjà importées seront ignorées. Vérifiez ensuite les échéances et la plaque provisoire WEKA.";
 if(!confirm(message))return;
 const button=$('import-label');if(button)button.style.opacity='.45';
 const result={vehicles:0,maintenances:0,documents:0,skipped:0,errors:[]};
 try{
  let map=new Map();
  const existing=await client.from('nexis_fleet_vehicles').select('id,plate');
  if(existing.error)throw existing.error;
  let plates=new Map((existing.data||[]).map(v=>[v.plate.trim().toUpperCase(),v.id]));
  for(const v of payload.vehicles){
   if(!v?.id||!String(v.plate||'').trim()){result.errors.push('Véhicule sans identifiant ou immatriculation');continue}
   let plateNumber=String(v.plate).trim().toUpperCase();
   let id=plates.get(plateNumber);
   if(!id){
    const record={plate:plateNumber,vehicle_type:String(v.type||'Tracteur'),brand:v.brand||null,model:v.model||null,model_year:v.year||null,vin:v.vin||null,odometer_km:v.km??null,driver_name:v.driver||null,status:['Actif','En maintenance','Immobilisé','À vendre'].includes(v.status)?v.status:'Actif'};
    const add=await client.from('nexis_fleet_vehicles').insert(record).select('id').single();
    if(add.error){
     if(add.error.code==='23505'){const again=await client.from('nexis_fleet_vehicles').select('id').eq('plate',plateNumber).single();if(again.error){result.errors.push(plateNumber+' : '+again.error.message);continue}id=again.data.id}
     else{result.errors.push(plateNumber+' : '+add.error.message);continue}
    }else{id=add.data.id;result.vehicles++}
    plates.set(plateNumber,id);
   }else result.skipped++;
   map.set(String(v.id),id);
  }
  const existingM=await client.from('nexis_fleet_maintenance').select('source_ref').not('source_ref','is',null);
  if(existingM.error)throw existingM.error;
  const seenM=new Set((existingM.data||[]).map(x=>x.source_ref));
  for(const m of payload.maintenances){
   const ref='nexis-excel:'+String(m.id||'');
   const vid=map.get(String(m.vehicleId));
   if(!m?.id||!vid||!m.date){result.errors.push('Entretien '+String(m?.id||'?')+' : véhicule/date manquant');continue}
   if(seenM.has(ref)){result.skipped++;continue}
   const row={source_ref:ref,vehicle_id:vid,kind:String(m.type||'Entretien'),performed_on:m.date,performed_km:m.km??null,next_due_km:m.nextKm??null,next_due_on:m.nextDate||null,cost_fcfa:Number(m.cost)||0,garage:m.garage||null,notes:m.note||null};
   const x=await client.from('nexis_fleet_maintenance').insert(row);
   if(x.error){if(x.error.code==='23505'){result.skipped++;seenM.add(ref)}else result.errors.push('Entretien '+m.id+' : '+x.error.message)}else{result.maintenances++;seenM.add(ref)}
  }
  const existingD=await client.from('nexis_fleet_documents').select('source_ref').not('source_ref','is',null);
  if(existingD.error)throw existingD.error;
  const seenD=new Set((existingD.data||[]).map(x=>x.source_ref));
  for(const d of payload.documents){
   const ref='nexis-excel:'+String(d.id||'');
   if(!d?.id){result.errors.push('Document sans identifiant');continue}
   if(seenD.has(ref)){result.skipped++;continue}
   if(d.vehicleId&&!map.has(String(d.vehicleId))){result.errors.push('Document '+d.id+' : véhicule introuvable');continue}
   const row={source_ref:ref,vehicle_id:d.vehicleId?map.get(String(d.vehicleId)):null,kind:String(d.kind||'Document'),valid_from:d.start||null,expires_on:d.end||null,notes:d.note||null};
   const x=await client.from('nexis_fleet_documents').insert(row);
   if(x.error){if(x.error.code==='23505'){result.skipped++;seenD.add(ref)}else result.errors.push('Document '+d.id+' : '+x.error.message)}else{result.documents++;seenD.add(ref)}
  }
  await refresh();
  alert('Import terminé.\nVéhicules ajoutés : '+result.vehicles+'\nEntretiens ajoutés : '+result.maintenances+'\nDocuments ajoutés : '+result.documents+'\nDéjà présents : '+result.skipped+'\nErreurs : '+result.errors.length+(result.errors.length?'\n\n'+result.errors.slice(0,7).join('\n'):'')+'\n\nAttention : le fichier Excel ne contient pas les dates de paiement ni les montants des assurances. Renseignez-les dans les fiches.');
 }catch(err){alertMsg("Import interrompu : "+(err.message||String(err))+" — les lignes déjà ajoutées sont conservées.",true)}
 finally{if(button)button.style.opacity='1'}
}
$('fleet-import').addEventListener('change',importFleetBackup);

async function logout(){await client.auth.signOut();user=null;role=null;show('auth')}
$('logout').addEventListener('click',logout);$('pending-logout').addEventListener('click',logout);
$('login-form').addEventListener('submit',async e=>{
 e.preventDefault();errBox('auth-error','');const email=$('login-email').value.trim(),password=$('login-password').value;
 const {error}=await client.auth.signInWithPassword({email,password});
 if(error){errBox('auth-error',error.message);return}
 await loadSession();
});
$('signup-button').addEventListener('click',async()=>{
 const email=$('login-email').value.trim(),password=$('login-password').value;
 if(!email||password.length<6){errBox('auth-error','Indiquez votre e-mail et un mot de passe d’au moins 6 caractères.');return}
 const {error}=await client.auth.signUp({email,password,options:{emailRedirectTo:location.origin+location.pathname}});
 if(error){errBox('auth-error',error.message);return}
 errBox('auth-error','Compte demandé. Vérifiez l’e-mail de confirmation, puis connectez-vous. Votre accès aux données doit ensuite être validé par l’administrateur.');
});
if(!client){show('auth');errBox('auth-error','Service de connexion indisponible.')}else loadSession();
})();