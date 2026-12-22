/* NEXIS — sauvegarde partagée. Aperçu isolé uniquement, sans utilisateurs individuels.
   Code d'accès fourni une fois sur chaque poste. Aucune clé privilégiée dans le navigateur. */
(function(){
'use strict';
const MODULE=document.currentScript?.dataset.module||(location.pathname.includes('stock')?'stock':'fleet');
const LOCAL_KEY=MODULE==='stock'?'nexis_atelier_stock_v1':'nexis_fleet_safe_preview_v1';
const SECRET_KEY='nexis_shared_access_code_v1';
const ENDPOINT='https://xwlcjfzychdygveqgbns.supabase.co/functions/v1/nexis-shared-sync?module='+MODULE;
let passcode=sessionStorage.getItem(SECRET_KEY)||'', revision=0, armed=false;
let isSaving=false, isLoading=false, dirty=false, changedAgain=false, saveTimer=null, pollTimer=null;
let panel,status,connectInput,connectButton,downloadButton,disconnectButton,refreshButton;
function local(){return localStorage.getItem(LOCAL_KEY)}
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
function badge(message,kind){
 if(status){status.textContent=message;status.dataset.kind=kind||'neutral'}
 if(panel){panel.dataset.state=kind||'neutral'}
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
function idleRefresh(){
 if(!armed||isSaving||isLoading||dirty||document.visibilityState==='hidden')return;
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
  if(localSnapshot===newData){
   revision=remote.revision;badge('En ligne · données à jour','success');return;
  }
  if(!manual&&document.visibilityState==='hidden')return;
  if(!confirm('Des changements ont été enregistrés sur l’autre ordinateur. Télécharger une copie locale puis actualiser depuis Supabase ?')){badge('Données plus récentes en ligne. Actualisez avant de saisir.','warning');armed=false;return}
  if(localSnapshot)exportCurrent();
  localStorage.setItem(LOCAL_KEY,newData);
  revision=remote.revision;badge('Données reçues · actualisation','success');
  location.reload();
 } else if(manual)badge('En ligne · données à jour','success');
 }catch(e){badge('Vérification impossible : '+e.message,'warning')}
 finally{isLoading=false}
}
function scheduleSave(){if(!armed)return;dirty=true;changedAgain=true;badge('Modification locale · enregistrement…','warning');clearTimeout(saveTimer);saveTimer=setTimeout(()=>void save(),1100)}
async function save(){
 if(!armed||isSaving||!dirty)return;
 isSaving=true;changedAgain=false;
 try{
  const update=payload();
  const saved=await request('PUT',{revision,payload:update});
  revision=saved.revision;
  dirty=changedAgain;
  badge(dirty?'Nouvelle modification · enregistrement en cours':'Enregistré en ligne ✓','success');
 }catch(e){
  armed=false;
  badge('Non synchronisé : '+e.message+' — vos modifications restent sur cet ordinateur. Exportez le JSON avant toute autre opération.','error');
 }
 finally{isSaving=false;if(armed&&dirty){clearTimeout(saveTimer);saveTimer=setTimeout(()=>void save(),800)}}
}
async function connect(){
 const entered=(connectInput?.value||'').trim();
 if(entered)passcode=entered;
 if(!passcode){badge('Saisissez le code d’accès partagé.','warning');return}
 connectButton.disabled=true;badge('Vérification de Supabase…','warning');
 try{
 const remote=await request('GET');
 const newData=JSON.stringify(unpack(remote.payload));
 const old=local();
 if(old!==newData){
  if(!confirm('Charger les données partagées '+(MODULE==='fleet'?'de la flotte':'du stock atelier')+' depuis Supabase ?\n\nUne copie de la version locale sera téléchargée avant remplacement. Ce chargement NE sauvegarde PAS les éventuelles modifications locales non envoyées.')){badge('Connexion suspendue. Aucune donnée n’a été remplacée.','neutral');return}
  if(old)exportCurrent();
  localStorage.setItem(LOCAL_KEY,newData);
  sessionStorage.setItem(SECRET_KEY,passcode);
  sessionStorage.setItem('nexis_shared_revision_'+MODULE,String(remote.revision));
  location.reload();return;
 }
 revision=remote.revision;armed=true;dirty=false;
 sessionStorage.setItem(SECRET_KEY,passcode);
 panel.querySelector('[data-cloud-controls]').hidden=false;
 panel.querySelector('[data-cloud-connect]').hidden=true;
 badge('Enregistré en ligne ✓ · synchronisation active','success');
 }catch(e){badge('Impossible de se connecter : '+e.message,'error');passcode=''}
 finally{connectButton.disabled=false}
}
function disconnect(){
 if(dirty||isSaving){badge('Sauvegarde non terminée. Attendez la confirmation ou exportez votre JSON.','error');return}
 armed=false;passcode='';revision=0;clearTimeout(saveTimer);sessionStorage.removeItem(SECRET_KEY);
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
 panel.style.cssText='font-family:inherit;position:relative;z-index:20;margin:10px 0 14px;border:1px solid #dae4f1;border-radius:12px;background:#fff;padding:12px 14px;box-shadow:0 2px 8px #19345208';
 panel.innerHTML='<div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap"><strong style="color:#1a3d66;font-size:13px">☁ Sauvegarde partagée</strong><span id="nexis-cloud-status" role="status" style="font-size:12px;color:#5d6c80">Non connecté</span><div data-cloud-connect style="margin-left:auto;display:flex;align-items:center;gap:7px;flex-wrap:wrap"><input type="password" autocomplete="off" placeholder="Code d’accès partagé" aria-label="Code partagé" style="width:178px;padding:8px;border:1px solid #d5dfea;border-radius:8px;font-size:12px"><button type="button" data-connect style="cursor:pointer;border:0;border-radius:8px;background:#2359a1;color:white;padding:9px 12px;font-size:12px;font-weight:750">Connecter</button></div><div data-cloud-controls hidden style="margin-left:auto;display:flex;align-items:center;gap:7px;flex-wrap:wrap"><button data-refresh type="button">Actualiser</button><button data-backup type="button">Exporter JSON</button><button data-disconnect type="button">Déconnecter</button></div></div><p style="margin:8px 0 0;color:#8592a3;font-size:10px">Base Supabase de test · sauvegarde après chaque modification · accès par code partagé · pièces jointes non synchronisées.</p>';
 target.insertAdjacentElement('afterend',panel);
 status=panel.querySelector('#nexis-cloud-status');
 connectInput=panel.querySelector('input');connectButton=panel.querySelector('[data-connect]');
 refreshButton=panel.querySelector('[data-refresh]');
 downloadButton=panel.querySelector('[data-backup]');
 disconnectButton=panel.querySelector('[data-disconnect]');
 for(const btn of [refreshButton,downloadButton,disconnectButton])btn.style.cssText='background:#f2f6fb;color:#234a73;border:1px solid #dce4ef;padding:8px;border-radius:8px;cursor:pointer;font-size:11px;font-weight:700';
 connectButton.onclick=()=>void connect();
 connectInput.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();void connect()}});
 refreshButton.onclick=()=>void checkRemote(true);
 downloadButton.onclick=exportCurrent;
 disconnectButton.onclick=disconnect;
 if(passcode){connectInput.value=passcode;void connect()}
}
window.NexisCloud={changed(m){if(m===MODULE)scheduleSave()}};
window.addEventListener('focus',idleRefresh);
document.addEventListener('visibilitychange',idleRefresh);
pollTimer=setInterval(idleRefresh,20000);
window.addEventListener('beforeunload',e=>{if(armed&&(dirty||isSaving)){e.preventDefault();e.returnValue=''}});
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',ui);else ui();
})();