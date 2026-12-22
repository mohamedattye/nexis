/* NEXIS — synchronized operations preview. No production database touched. */
(function(){
'use strict';
const API='https://xwlcjfzychdygveqgbns.supabase.co';
const KEY='sb_publishable_Iq6-OAh3wdR_YYvtNZ40-w_fD6m65xL';
const module=document.currentScript?.getAttribute('data-module')||(location.pathname.includes('stock')?'stock':'fleet');
const localKey=module==='fleet'?'nexis_fleet_safe_preview_v1':'nexis_atelier_stock_v1';
const tokenKey='nexis_cloud_session_v1';
const armKey='nexis_cloud_active_'+module;
let session=null,onlineRevision=null,armed=false,working=false,queue=null,broken=false,panel,form,status,actions;
const h=()=>({'apikey':KEY,'Content-Type':'application/json'});
const safe=s=>String(s||'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const backupFile=(value)=>{let data=new Blob([value],{type:'application/json'});let url=URL.createObjectURL(data),a=document.createElement('a');a.href=url;a.download='NEXIS-avant-synchronisation-'+module+'-'+new Date().toISOString().slice(0,10)+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),30000)};
const setStatus=(message,type='info')=>{if(status){status.textContent=message;status.dataset.status=type}};
function readLocal(){let x=localStorage.getItem(localKey);return x?JSON.parse(x):null}
function cloudPayload(){const data=readLocal();if(!data)throw Error('Aucune donnée locale à enregistrer.');return module==='stock'?{version:1,stock:data,exportedAt:new Date().toISOString()}:{version:1,...data,exportedAt:new Date().toISOString()}}
function extracted(remote){const d=module==='stock'?(remote.stock||remote):remote;if(module==='stock'&&(!Array.isArray(d.items)||!Array.isArray(d.moves)))throw Error('Données de stock non reconnues.');if(module==='fleet'&&(!Array.isArray(d.vehicles)||!Array.isArray(d.maintenances)||!Array.isArray(d.documents)))throw Error('Données de flotte non reconnues.');return d}
function remember(){try{sessionStorage.setItem(tokenKey,JSON.stringify(session))}catch(e){}}
async function req(path,opts={},authed=true,mayRetry=true){
 if(authed)await refreshIfNeeded();
 const headers={...h(),...(authed?{'Authorization':'Bearer '+session.access_token}:{}),...(opts.headers||{})};
 const response=await fetch(API+path,{...opts,headers,cache:'no-store'});
 let value;const content=await response.text();try{value=content?JSON.parse(content):null}catch(e){value=content}
 if(!response.ok)throw Error((value&&typeof value==='object'&&(value.msg||value.message||value.error_description||value.error))||'Erreur réseau '+response.status);
 return value;
}
async function refreshIfNeeded(){
 if(!session?.access_token)throw Error('Connectez-vous à Supabase.');
 if(Date.now()<(Number(session.expires_at||0)*1000-90000))return;
 if(!session.refresh_token)throw Error('Session expirée : reconnectez-vous.');
 const s=await fetch(API+'/auth/v1/token?grant_type=refresh_token',{method:'POST',headers:h(),body:JSON.stringify({refresh_token:session.refresh_token})});
 const j=await s.json();if(!s.ok)throw Error('Session expirée : reconnectez-vous.');
 session={...j,expires_at:Math.floor(Date.now()/1000)+j.expires_in};remember();
}
async function remote(){
 const rows=await req('/rest/v1/nexis_ops_current?module=eq.'+module+'&select=module,revision,payload,updated_at');
 if(!Array.isArray(rows)||rows.length!==1)throw Error('Sauvegarde inaccessible. Votre compte doit être autorisé pour NEXIS.');
 return rows[0];
}
function updateActions(){
 if(!actions)return;
 actions.hidden=!session;
 form.hidden=!!session;
 const active=actions.querySelector('[data-cloud-arm]');if(active)active.hidden=!armed;
 const load=actions.querySelector('[data-cloud-load]');if(load)load.hidden=armed;
 const pub=actions.querySelector('[data-cloud-publish]');if(pub)pub.hidden=armed;
}
async function login(e){
 e.preventDefault();
 const email=panel.querySelector('[name="email"]').value.trim(),password=panel.querySelector('[name="password"]').value;
 if(!email||!password)return;
 setStatus('Connexion sécurisée en cours…');
 try{
 const r=await req('/auth/v1/token?grant_type=password',{method:'POST',body:JSON.stringify({email,password})},false);
 session={...r,expires_at:Math.floor(Date.now()/1000)+r.expires_in};
 remember();
 await remote();onlineRevision=null;armed=false;broken=false;sessionStorage.removeItem(armKey);
 setStatus('Connecté. Choisissez « Charger Supabase » pour repartir des données centralisées, ou « Envoyer ce navigateur » pour publier une copie locale.','success');
 updateActions();
 }catch(err){session=null;sessionStorage.removeItem(tokenKey);setStatus('Connexion impossible : '+err.message,'error');updateActions()}
 finally{panel.querySelector('[name="password"]').value=''}
}
async function loadFromServer(){
 try{
 const data=await remote(),next=extracted(data.payload),old=localStorage.getItem(localKey);
 const what=module==='fleet'?next.vehicles.length+' véhicules et '+next.documents.length+' documents':next.items.length+' références de stock';
 if(!confirm('Charger '+what+' depuis Supabase ? La version locale actuelle sera téléchargée avant remplacement. Les pièces jointes déjà présentes dans ce navigateur ne sont pas incluses dans cette synchronisation.'))return;
 if(old)backupFile(old);
 localStorage.setItem(localKey,JSON.stringify(next));
 onlineRevision=data.revision;armed=true;broken=false;
 sessionStorage.setItem(armKey,String(onlineRevision));
 setStatus('Données chargées et synchronisation activée. Actualisation de la page…','success');
 location.reload();
 }catch(err){setStatus('Chargement interrompu : '+err.message,'error')}
}
async function publishLocal(){
 try{
 const local=cloudPayload();extracted(local);
 const server=await remote();
 const validServer=extracted(server.payload);
 const confirmation='ATTENTION — Remplacer la copie Supabase '+module.toUpperCase()+' (révision '+server.revision+') par les données de CE navigateur ?\n\n'+
 'Cette action remplacera la sauvegarde centrale. Utilisez plutôt « Charger Supabase » si vous ne savez pas laquelle est la plus récente.\n\n'+
 (module==='fleet'?'Local : '+local.vehicles.length+' véhicules. Supabase : '+validServer.vehicles.length+' véhicules.':'Local : '+local.stock.items.length+' références. Supabase : '+validServer.items.length+' références.')+
 '\n\nUne sauvegarde locale sera téléchargée avant envoi.';
 if(!confirm(confirmation))return;
 backupFile(JSON.stringify(local));
 setStatus('Envoi de la copie locale…');
 const rows=await req('/rest/v1/nexis_ops_current?module=eq.'+module+'&revision=eq.'+server.revision,{method:'PATCH',headers:{Prefer:'return=representation'},body:JSON.stringify({payload:local,revision:server.revision+1,updated_at:new Date().toISOString()})});
 if(!Array.isArray(rows)||rows.length!==1)throw Error('Les données en ligne ont changé entretemps. Rechargez depuis Supabase.');
 onlineRevision=server.revision+1;armed=true;broken=false;sessionStorage.setItem(armKey,String(onlineRevision));
 setStatus('Données publiées sur Supabase. Sauvegarde automatique activée.','success');updateActions();
 }catch(err){setStatus('Envoi refusé : '+err.message,'error')}
}
async function flush(){
 if(working||!armed||broken)return;working=true;
 try{
 while(queue!==null&&!broken){
  const copy=queue;queue=null;setStatus('Enregistrement sur Supabase…');
  const rows=await req('/rest/v1/nexis_ops_current?module=eq.'+module+'&revision=eq.'+onlineRevision,
   {method:'PATCH',headers:{Prefer:'return=representation'},body:JSON.stringify({payload:copy,revision:onlineRevision+1,updated_at:new Date().toISOString()})});
  if(!Array.isArray(rows)||rows.length!==1){broken=true;sessionStorage.removeItem(armKey);setStatus('Conflit : cette sauvegarde a été modifiée ailleurs. Vos modifications sont conservées sur cet ordinateur. Faites une exportation JSON avant de charger la version en ligne.','error');break}
  onlineRevision++;sessionStorage.setItem(armKey,String(onlineRevision));setStatus('Enregistré en ligne · '+new Date().toLocaleTimeString('fr-FR'),'success');
 }
 }catch(err){broken=true;sessionStorage.removeItem(armKey);setStatus('Sauvegarde en ligne non confirmée : '+err.message+'. Les données locales restent présentes. Réessayez après vérification.','error')}
 finally{working=false}
}
window.NexisCloud={changed(which){
 if(which!==module)return;
 if(!armed||broken){if(broken)setStatus('Modification locale conservée, mais synchronisation interrompue.','error');return}
 try{queue=cloudPayload();void flush()}catch(err){setStatus(err.message,'error')}
}};
function mount(){
 const target=document.querySelector('.subnav .toolbar, .stock-tools .toolbar, .stock-tools')||document.querySelector('main');
 if(!target)return;
 panel=document.createElement('details');panel.id='nexis-cloud-panel';
 panel.style.cssText='display:block;position:relative;z-index:100;background:#fff;border:1px solid #dce5ef;border-radius:12px;padding:9px 12px;margin:9px 0;max-width:450px;font-family:inherit';
 panel.innerHTML='<summary style="cursor:pointer;color:#1a436c;font-weight:800;font-size:12px">☁ Supabase · Sauvegarde sécurisée</summary>'+
 '<p id="nexis-cloud-status" role="status" style="font-size:12px;line-height:1.5;color:#53647c;margin:9px 0">Connexion inactive. Les données restent enregistrées localement.</p>'+
 '<form id="nexis-cloud-login" style="display:grid;gap:6px"><input name="email" type="email" required autocomplete="username" placeholder="Adresse e-mail autorisée" style="padding:9px;border:1px solid #d8e1ec;border-radius:8px"><input name="password" type="password" required autocomplete="current-password" placeholder="Mot de passe" style="padding:9px;border:1px solid #d8e1ec;border-radius:8px"><button type="submit" style="background:#1c4d8c;color:white;border:0;border-radius:8px;padding:10px;cursor:pointer">Se connecter</button></form>'+
 '<div id="nexis-cloud-actions" hidden style="display:grid;gap:7px"><button data-cloud-load type="button">↓ Charger les données Supabase</button><button data-cloud-publish type="button">↑ Envoyer ce navigateur vers Supabase</button><button data-cloud-arm type="button">↻ Vérifier la synchronisation</button><button data-cloud-logout type="button">Se déconnecter</button></div>'+
 '<p style="font-size:10px;color:#8895a5;margin-bottom:1px">Projet de test isolé. Aucun accès aux courses de production. Les pièces jointes restent dans le navigateur.</p>';
 (target.parentElement||target).insertBefore(panel,target.nextSibling);
 form=panel.querySelector('form');status=panel.querySelector('#nexis-cloud-status');actions=panel.querySelector('#nexis-cloud-actions');
 for(const b of actions.querySelectorAll('button'))b.style.cssText='background:#f5f8fd;color:#24496e;padding:9px;border-radius:8px;border:1px solid #e2e9f2;cursor:pointer;font-weight:750;font-size:11px';
 form.addEventListener('submit',login);
 actions.querySelector('[data-cloud-load]').onclick=loadFromServer;
 actions.querySelector('[data-cloud-publish]').onclick=publishLocal;
 actions.querySelector('[data-cloud-arm]').onclick=async()=>{try{let current=await remote();if(current.revision!==onlineRevision){armed=false;broken=true;sessionStorage.removeItem(armKey);setStatus('Une autre modification est disponible. Téléchargez votre JSON local avant de charger la nouvelle version.','error')}else setStatus('Connecté · données à jour','success')}catch(e){setStatus(e.message,'error')}};
 actions.querySelector('[data-cloud-logout]').onclick=()=>{session=null;armed=false;broken=false;queue=null;sessionStorage.removeItem(tokenKey);sessionStorage.removeItem(armKey);setStatus('Déconnecté : utilisation locale uniquement.');updateActions()};
 updateActions();
}
async function start(){
 mount();
 try{
 const stored=JSON.parse(sessionStorage.getItem(tokenKey)||'null');
 if(stored?.access_token){session=stored;let r=await remote();updateActions();
   const saved=Number(sessionStorage.getItem(armKey)||0);
   if(saved&&saved===r.revision){armed=true;onlineRevision=saved;setStatus('Connecté · sauvegarde automatique active','success')}
   else {armed=false;onlineRevision=null;sessionStorage.removeItem(armKey);setStatus('Connecté · choisissez une copie à ouvrir avant de synchroniser.','info')}
   updateActions();
 }
 }catch(e){session=null;sessionStorage.removeItem(tokenKey);sessionStorage.removeItem(armKey);setStatus('Reconnectez-vous : '+e.message,'error');updateActions()}
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start);else void start();
})();