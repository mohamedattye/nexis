/* NEXIS — sauvegarde partagée. Production NEXIS, accès par code partagé en attendant les comptes individuels.
   Code d'accès fourni une fois sur chaque poste. Aucune clé privilégiée dans le navigateur. */
(function(){
'use strict';
const MODULE=document.currentScript?.dataset.module||(location.pathname.includes('stock')?'stock':'fleet');
const LOCAL_KEY=MODULE==='stock'?'nexis_atelier_stock_v1':'nexis_fleet_safe_preview_v1';
const SECRET_KEY='nexis_prod_fleet_stock_access_v1';
const BASE_KEY='nexis_ops_last_synced_'+MODULE;
const ENDPOINT='https://ifspadsghwizzjofcscf.supabase.co/functions/v1/nexis-ops-sync?module='+MODULE;
let passcode=localStorage.getItem(SECRET_KEY)||sessionStorage.getItem(SECRET_KEY)||'', revision=0, armed=false;
let isSaving=false, isLoading=false, dirty=false, changedAgain=false, saveTimer=null, pollTimer=null, newerOnline=false;
let panel,status,connectInput,connectButton,downloadButton,disconnectButton,refreshButton,publishButton,loadButton;
function local(){return localStorage.getItem(LOCAL_KEY)}
// A canonical fingerprint helps decide whether the local copy may safely receive remote changes.
function canonical(value,root=true){
 if(Array.isArray(value))return value.map(x=>canonical(x,false));
 if(value&&typeof value==='object'){
  const o={};Object.keys(value).sort().forEach(k=>{
   if(root&&MODULE==='fleet'&&(k==='exportedAt'||k==='version'))return;
   o[k]=canonical(value[k],false);
  });return o;
 }
 return value;
}
function fingerprint(value){return JSON.stringify(canonical(value))}
function markSynced(value){
 try{localStorage.setItem(BASE_KEY,fingerprint(value));}
 catch(e){/* Sync works without this cache, but automated updates require manual confirmation. */}
}
function localUnchanged(){
 try{
  const base=localStorage.getItem(BASE_KEY);
  return !!base && !!local() && base===fingerprint(validate(JSON.parse(local())));
 }catch(e){return false}
}
function rememberAccess(){
 localStorage.setItem(SECRET_KEY,passcode);
 sessionStorage.setItem(SECRET_KEY,passcode);
}

function validate(raw){
 if(!raw||typeof raw!=='object')throw Error('Fichier non reconnu');
 if(MODULE==='fleet'&&(!Array.isArray(raw.vehicles)||!Array.isArray(raw.maintenances)||!Array.isArray(raw.documents)))throw Error('Données flotte invalides');
 if(MODULE==='stock'&&(!Array.isArray(raw.items)||!Array.isArray(raw.moves)))throw Error('Données stock invalides');
 return raw;
}
function payload(){
 const str=local();
 if(!str)throw Error('Aucune donnée enregistrée dans le navigateur.');
 const data=validate(JSON.parse(str));
 return MODULE==='stock'?{version:1,stock:data,exportedAt:new Date().toISOString()}:{...data,version:1,exportedAt:new Date().toISOString()};
}
function unpack(blob){
 const candidate=MODULE==='stock'?(blob&&blob.stock):blob;
 return validate(candidate);
}
function description(value){
 const x=validate(value);
 return MODULE==='fleet' ? x.vehicles.length+' véhicules, '+x.maintenances.length+' entretiens, '+x.documents.length+' documents' : x.items.length+' références de stock, '+x.moves.length+' mouvements';
}
function cloudDate(d){
 const date=new Date(d||'');return Number.isFinite(date.getTime())?date.toLocaleString('fr-FR',{dateStyle:'short',timeStyle:'short'}):'date non disponible';
}
function badge(message,kind){
 if(status){status.textContent=message;status.dataset.kind=kind||'neutral'}
 if(panel){panel.dataset.state=kind||'neutral'}
 const label=document.querySelector('.hero-meta .hero-chip:last-child');
 if(label)label.innerHTML=armed? '☁ <b>Supabase actif</b>':'💻 <b>Mode local</b>';
 const notice=document.getElementById('nexis-storage-notice');
 if(notice){
  if(armed)notice.innerHTML='<strong>Sauvegarde en ligne activée.</strong> Les changements sont envoyés à Supabase. Vérifiez le statut « Enregistré en ligne » avant de quitter. Les pièces jointes nécessitent toujours une sauvegarde séparée.';
  else notice.innerHTML='<strong>Sauvegarde Supabase disponible.</strong> Le module n\'est pas encore connecté. Vos données restent dans ce navigateur. Connectez-le avec le code partagé après avoir exporté une copie JSON.';
 }
}
function exportCurrent(){
 const content=local();if(!content)return;
 const blob=new Blob([content],{type:'application/json;charset=utf-8'}),u=URL.createObjectURL(blob);
 const a=document.createElement('a');a.href=u;a.download='nexis-'+MODULE+'-copie-locale-'+new Date().toISOString().slice(0,10)+'.json';
 document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),1000);
}
async function request(method,value){
 if(!passcode)throw Error('Code d’accès nécessaire.');
 let r;
 try{r=await fetch(ENDPOINT,{method,cache:'no-store',headers:{Authorization:'Bearer '+passcode,'Content-Type':'application/json'},...(value?{body:JSON.stringify(value)}:{})})}
 catch(e){throw Error('Connexion au serveur impossible.')}
 let json=null;try{json=await r.json()}catch{}
 if(!r.ok)throw Error(json?.error||('Erreur réseau '+r.status));
 return json;
}
async function publishLocal(){
 if(isSaving||isLoading||dirty){badge('Une autre opération est en cours.','warning');return}
 isLoading=true;
 try {
  const localData=payload(),server=await request('GET'),online=unpack(server.payload);
  const localCount=MODULE==='fleet'?localData.vehicles.length+' véhicules':localData.stock.items.length+' références';
  const remoteCount=MODULE==='fleet'?online.vehicles.length+' véhicules':online.items.length+' références';
  if(!confirm('Publier les données de cet ordinateur dans Supabase ?\\n\\nIci : '+localCount+'\\nEn ligne : '+remoteCount+'\\n\\nLa version en ligne sera remplacée et son ancienne version archivée. Utilisez cette option uniquement si cet ordinateur possède les dernières données. Une copie JSON locale sera téléchargée.'))return;
  exportCurrent();
  const result=await request('PUT',{revision:server.revision,payload:localData});
  revision=result.revision;armed=true;newerOnline=false;dirty=false;
  markSynced(MODULE==='stock'?localData.stock:localData);rememberAccess();
  panel.querySelector('[data-cloud-controls]').hidden=false;
  panel.querySelector('[data-cloud-connect]').hidden=true;
  badge('Copie de cet ordinateur enregistrée en ligne ✓','success');
 }catch(err){badge('Envoi interrompu : '+err.message+' · aucune donnée locale supprimée.','error')}
 finally{isLoading=false}
}
async function loadRemoteConfirm(){
 if(isLoading||isSaving||dirty){badge('Une sauvegarde est en cours. Conservez vos données locales.','warning');return}
 isLoading=true;
 try{
  const remote=await request('GET'),newData=unpack(remote.payload),existing=local();
  const localDesc=existing?description(JSON.parse(existing)):'aucune donnée locale';
  const remoteDesc=description(newData);
  if(!confirm('CHARGER SUPABASE — Cela remplacera les informations actuellement présentes sur CET ordinateur.\\n\\nOrdinateur : '+localDesc+'\\nSupabase : '+remoteDesc+'\\nDernière mise à jour cloud : '+cloudDate(remote.updated_at)+'\\n\\nUne copie JSON de cet ordinateur sera téléchargée avant remplacement. Si les données les plus récentes sont ici, choisissez plutôt « Publier cet ordinateur ». Continuer ?'))return;
  if(existing)exportCurrent();
  localStorage.setItem(LOCAL_KEY,JSON.stringify(newData));
  markSynced(newData);
  rememberAccess();
  location.reload();
 }catch(e){badge('Chargement impossible : '+e.message+'. Les données locales sont conservées.','error')}
 finally{isLoading=false}
}
function idleRefresh(){
 if(!armed||isSaving||isLoading||dirty||newerOnline||document.visibilityState==='hidden')return;
 void checkRemote(false);
}
async function checkRemote(manual){
 if(!armed||isSaving||isLoading||dirty)return;
 isLoading=true;
 try{
 const remote=await request('GET');
 if(remote.revision!==revision){
  const localSnapshot=local();
  const newData=JSON.stringify(unpack(remote.payload));
  const remoteValue=unpack(remote.payload);
  const localMatches=localSnapshot&&fingerprint(validate(JSON.parse(localSnapshot)))===fingerprint(remoteValue);
  if(localMatches){
   revision=remote.revision;markSynced(remoteValue);badge('En ligne · données à jour','success');return;
  }
  if(localUnchanged()){
   localStorage.setItem(LOCAL_KEY,newData);
   markSynced(remoteValue);revision=remote.revision;newerOnline=false;
   badge('Mise à jour reçue depuis Supabase ✓','success');
   location.reload();return;
  }
  if(!manual){newerOnline=true;badge('Nouvelle version en ligne · cliquez sur Actualiser avant de modifier','warning');return}
  if(!confirm('Des changements ont été enregistrés sur un autre ordinateur. Charger ces données depuis Supabase ? Une copie JSON locale sera téléchargée avant toute modification.')){badge('Version plus récente en ligne · actualisation nécessaire avant saisie.','warning');newerOnline=true;return}
  if(localSnapshot)exportCurrent();
  localStorage.setItem(LOCAL_KEY,newData);
  revision=remote.revision;markSynced(remoteValue);newerOnline=false;badge('Données reçues · actualisation','success');
  location.reload();
 } else if(manual)badge('Consultation Supabase réussie · dernière mise à jour centrale : '+cloudDate(remote.updated_at),'success');
 }catch(e){badge('Vérification impossible : '+e.message,'warning')}
 finally{isLoading=false}
}
function scheduleSave(){if(!armed)return;if(newerOnline){armed=false;badge('Modification conservée localement. Version plus récente en ligne : exportez votre JSON puis actualisez.','error');return}dirty=true;changedAgain=true;badge('Modification locale · enregistrement…','warning');clearTimeout(saveTimer);saveTimer=setTimeout(()=>void save(),1100)}
async function save(){
 if(!armed||isSaving||!dirty)return;
 isSaving=true;changedAgain=false;
 try{
  const update=payload();
  const saved=await request('PUT',{revision,payload:update});
  revision=saved.revision;
  markSynced(MODULE==='stock'?update.stock:update);
  dirty=changedAgain;newerOnline=false;
  badge(dirty?'Nouvelle modification · enregistrement en cours':'Enregistré en ligne ✓','success');
 }catch(e){
  armed=false;
  badge('Non synchronisé : '+e.message+' — vos modifications restent sur cet ordinateur. Exportez le JSON avant toute autre opération.','error');
 }
 finally{isSaving=false;if(armed&&dirty){clearTimeout(saveTimer);saveTimer=setTimeout(()=>void save(),800)}}
}
async function connect(auto=false){
 const entered=(connectInput?.value||'').trim();
 if(entered)passcode=entered;
 if(!passcode){badge('Saisissez le code d’accès partagé.','warning');return}
 connectButton.disabled=true;badge('Vérification de Supabase…','warning');
 try{
 const remote=await request('GET');
 const newData=JSON.stringify(unpack(remote.payload));
 const old=local();
 const remoteValue=unpack(remote.payload);
 const same=old&&fingerprint(validate(JSON.parse(old)))===fingerprint(remoteValue);
 if(!same){
  // Re-open on the same authorized computer: only overwrite local data silently
  // when it is an unchanged copy of the last confirmed server version.
  const safeAuto=auto&&localUnchanged();
  if(!safeAuto){
    armed=false;
    loadButton.hidden=false;
    badge('Attention : données locales différentes de Supabase. Ici : '+(old?description(JSON.parse(old)):'aucune donnée')+' · Supabase : '+description(remoteValue)+' (du '+cloudDate(remote.updated_at)+'). Aucun remplacement effectué. Choisissez une copie et conservez un JSON.','warning');
    return;
  }
  if(old&&!safeAuto)exportCurrent();
  localStorage.setItem(LOCAL_KEY,newData);
  markSynced(remoteValue);rememberAccess();
  location.reload();return;
 }
 revision=remote.revision;armed=true;dirty=false;newerOnline=false;
 markSynced(remoteValue);rememberAccess();
 panel.querySelector('[data-cloud-controls]').hidden=false;
 panel.querySelector('[data-cloud-connect]').hidden=true;
 badge('Connexion Supabase active · copie centrale du '+cloudDate(remote.updated_at)+' · aucun nouvel enregistrement confirmé sur cet appareil.','success');
 }catch(e){badge('Impossible de se connecter : '+e.message,'error');passcode=''}
 finally{connectButton.disabled=false}
}
function disconnect(){
 if(dirty||isSaving){badge('Sauvegarde non terminée. Attendez la confirmation ou exportez votre JSON.','error');return}
 armed=false;passcode='';revision=0;clearTimeout(saveTimer);sessionStorage.removeItem(SECRET_KEY);localStorage.removeItem(SECRET_KEY);localStorage.removeItem(BASE_KEY);
 sessionStorage.removeItem('nexis_shared_revision_'+MODULE);
 panel.querySelector('[data-cloud-controls]').hidden=true;
 panel.querySelector('[data-cloud-connect]').hidden=false;
 if(connectInput)connectInput.value='';
 badge('Mode local · aucune sauvegarde automatique','neutral');
}
function ui(){
 const target=document.querySelector('.subnav')||document.querySelector('.stock-tools')||document.querySelector('main');
 if(!target)return;
 panel=document.createElement('section');
 panel.className='nexis-cloud-bar';
 panel.style.cssText='font-family:inherit;position:relative;z-index:1;margin:10px 0 14px;border:1px solid #dae4f1;border-radius:12px;background:#fff;padding:12px 14px;box-shadow:0 2px 8px #19345208';
 const rule=document.createElement('style');rule.textContent='.nexis-cloud-bar [hidden]{display:none !important}';document.head.appendChild(rule);
 panel.innerHTML='<div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap"><strong style="color:#1a3d66;font-size:13px">☁ Sauvegarde automatique</strong><span id="nexis-cloud-status" role="status" style="font-size:12px;color:#5d6c80">Non connecté</span><div data-cloud-connect style="margin-left:auto;display:flex;align-items:center;gap:7px;flex-wrap:wrap"><input type="password" autocomplete="off" placeholder="Code d’accès partagé" aria-label="Code partagé" style="width:178px;padding:8px;border:1px solid #d5dfea;border-radius:8px;font-size:12px"><button type="button" data-connect style="cursor:pointer;border:0;border-radius:8px;background:#2359a1;color:white;padding:9px 12px;font-size:12px;font-weight:750">Connecter</button><button type="button" data-publish style="cursor:pointer;border:1px solid #d5dfea;border-radius:8px;background:#f3f7fc;color:#1c4d87;padding:9px 12px;font-size:11px;font-weight:700">Publier cet ordinateur</button><button type="button" data-load hidden style="cursor:pointer;border:1px solid #d5dfea;border-radius:8px;background:#fff;color:#1c4d87;padding:9px 12px;font-size:11px;font-weight:700">Charger Supabase</button></div><div data-cloud-controls hidden style="margin-left:auto;display:flex;align-items:center;gap:7px;flex-wrap:wrap"><button data-refresh type="button">Actualiser</button><button data-backup type="button">Exporter JSON</button><button data-disconnect type="button">Déconnecter</button></div></div><p style="margin:8px 0 0;color:#8592a3;font-size:10px">Supabase NEXIS · connexion mémorisée sur cet appareil · chaque modification s’enregistre automatiquement · pièces jointes à sauvegarder séparément.</p>';
 target.insertAdjacentElement('afterend',panel);
 status=panel.querySelector('#nexis-cloud-status');
 connectInput=panel.querySelector('input');connectButton=panel.querySelector('[data-connect]');
 refreshButton=panel.querySelector('[data-refresh]');
 downloadButton=panel.querySelector('[data-backup]');
 disconnectButton=panel.querySelector('[data-disconnect]');publishButton=panel.querySelector('[data-publish]');loadButton=panel.querySelector('[data-load]');
 for(const btn of [refreshButton,downloadButton,disconnectButton])btn.style.cssText='background:#f2f6fb;color:#234a73;border:1px solid #dce4ef;padding:8px;border-radius:8px;cursor:pointer;font-size:11px;font-weight:700';
 connectButton.onclick=()=>void connect();loadButton.onclick=()=>{passcode=(connectInput?.value||'').trim()||passcode;void loadRemoteConfirm()};publishButton.onclick=()=>{passcode=(connectInput?.value||'').trim()||passcode;if(!passcode){badge('Saisissez le code d’accès partagé.','warning');return}void publishLocal()};
 connectInput.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();void connect()}});
 refreshButton.onclick=()=>void checkRemote(true);
 downloadButton.onclick=exportCurrent;
 disconnectButton.onclick=disconnect;
 if(passcode){connectInput.value=passcode;badge('Rétablissement automatique de la connexion…','warning');void connect(true)}
}
window.NexisCloud={changed(m){if(m===MODULE)scheduleSave()}};
window.addEventListener('focus',idleRefresh);
document.addEventListener('visibilitychange',idleRefresh);
pollTimer=setInterval(idleRefresh,20000);
window.addEventListener('beforeunload',e=>{if(armed&&(dirty||isSaving)){e.preventDefault();e.returnValue=''}});
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',ui);else ui();
})();