'use strict';
window.Portal = (() => {
  const $ = id => document.getElementById(id);
  const el = (tag, cls, value) => {const node=document.createElement(tag);if(cls)node.className=cls;if(value!==undefined)node.textContent=String(value??'');return node;};
  const text=(id,value)=>{$(id).textContent=String(value??'');};
  const btn=(value,handler,cls='secondary')=>{const b=el('button','btn '+cls,value);b.type='button';b.addEventListener('click',handler);return b;};
  const status=(value,kind='')=>{const n=$('message');n.textContent=value||'';n.className='notice '+kind;n.hidden=!value;};
  const message=e=>{const m=String(e?.message||e||'Onbekende fout');if(/failed to fetch|network|load failed/i.test(m))return 'Geen verbinding met Supabase. Controleer je internetverbinding en of het project actief is.';if(/PGRST202|schema cache|could not find the function/i.test(m))return 'Het klantportaal is nog niet geactiveerd in Supabase. Vraag Optivio om dit af te ronden.';if(/invalid login credentials/i.test(m))return 'E-mailadres of wachtwoord is onjuist.';if(/email not confirmed/i.test(m))return 'Bevestig eerst je e-mailadres via de mail.';return m;};
  const client=storageKey=>{if(!window.supabase)throw Error('Supabase kon niet worden geladen. Controleer je internetverbinding.');const {url,key}=window.OPTIVIO_CONFIG;return window.supabase.createClient(url,key,storageKey?{auth:{storageKey}}:{});};
  const rpc=async(db,name,args={})=>{const {data,error}=await db.rpc(name,args);if(error)throw error;return data;};
  const money=n=>new Intl.NumberFormat('nl-NL',{style:'currency',currency:'EUR'}).format(Number(n)||0);
  const date=(v,withTime=false)=>{if(!v)return 'Nog niet gepland';const d=new Date(v.length===10?v+'T12:00:00':v);return Number.isNaN(d.getTime())?'Onbekend':d.toLocaleString('nl-NL',withTime?{dateStyle:'long',timeStyle:'short'}:{dateStyle:'long'});};
  const taskStatus=s=>({incoming:'Aanvraag ontvangen',accepted:'Geaccepteerd',rejected:'Afgewezen',planned:'Gepland',in_progress:'In uitvoering',completed:'Afgerond'})[s]||'In behandeling';
  const empty=value=>el('div','empty',value);
  const busy=async(button,fn)=>{if(button.disabled)return;button.disabled=true;try{await fn();}catch(e){status(message(e),'error');}finally{button.disabled=false;}};
  const setupInstall=()=>{let prompt;const b=$('installButton');window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();prompt=e;b.hidden=false;});b?.addEventListener('click',async()=>{if(prompt){await prompt.prompt();await prompt.userChoice;prompt=null;b.hidden=true;}});window.addEventListener('appinstalled',()=>{b.hidden=true;});if('serviceWorker'in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>{});};
  return {$,el,text,btn,status,message,client,rpc,money,date,taskStatus,empty,busy,setupInstall};
})();
