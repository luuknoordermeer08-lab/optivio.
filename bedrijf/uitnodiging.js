'use strict';
(async()=>{
 const $=id=>document.getElementById(id);
 const m=(msg,kind='')=>{const n=$('inviteMessage');n.textContent=msg;n.className='notice '+kind;n.hidden=!msg};
 const kind=new URLSearchParams(location.hash.slice(1)).get('type');
 const hasAccessToken=new URLSearchParams(location.hash.slice(1)).has('access_token');
 const isLink=hasAccessToken&&['invite','recovery'].includes(kind);
 let db;
 function recover(msg=''){ $('passwordForm').hidden=true;$('recoverForm').hidden=false;$('description').textContent='Vraag een nieuwe link aan als je nog geen wachtwoord hebt of het bent vergeten.';if(msg)m(msg,'error') }
 try{
  db=window.supabase.createClient(window.OPTIVIO_CONFIG.url,window.OPTIVIO_CONFIG.key,{auth:{storageKey:'optivio-bouw-invitation-v1',flowType:'implicit',detectSessionInUrl:true}});
  const {data,error}=await db.auth.getSession();
  if(error)recover('Deze link is niet geldig of verlopen.');
  else if(isLink&&data.session){
   const {data:u,error:ue}=await db.auth.getUser();
   if(ue||!u.user)recover('Deze link is niet geldig of verlopen.');
   else{$('description').textContent='Maak een nieuw wachtwoord voor '+u.user.email+'.';$('passwordForm').hidden=false}
  }else recover(new URLSearchParams(location.hash.slice(1)).has('error')?'Deze link is niet geldig of verlopen.':'');
  $('recoverForm').onsubmit=async e=>{e.preventDefault();const b=$('recoverButton');b.disabled=true;try{const {error}=await db.auth.resetPasswordForEmail($('recoverEmail').value.trim(),{redirectTo:location.origin+location.pathname});if(error)throw error;m('Als dit account bestaat, ontvang je een wachtwoordlink. Controleer ook je spam.','ok')}catch{m('De link kon niet worden aangevraagd. Probeer het later opnieuw.','error')}finally{b.disabled=false}};
  $('passwordForm').onsubmit=async e=>{e.preventDefault();const b=$('passwordButton');if($('newPassword').value!==$('repeatPassword').value){m('De wachtwoorden zijn niet gelijk.','error');return}b.disabled=true;try{if(!isLink)throw Error('Ongeldige link.');const {error}=await db.auth.updateUser({password:$('newPassword').value});if(error)throw error;await db.auth.signOut({scope:'local'});$('passwordForm').reset();$('passwordForm').hidden=true;$('description').textContent='Je wachtwoord is ingesteld. Kies hieronder de bedrijfsapp of Optivio Team, afhankelijk van je uitnodiging.';m('Wachtwoord opgeslagen.','ok')}catch(e){m(e.message||'Wachtwoord opslaan mislukt.','error')}finally{b.disabled=false}};
 }catch{recover('De verbinding kon niet worden geladen. Vernieuw de pagina.')}
})();
