'use strict';
(async()=>{
const {$,el,text,btn,status,message,client,rpc,money,date,taskStatus,empty}=Portal;
let worklog=[],workError='',editWork=null;
let prefs={},db,companyList=[],company=null,tasks=[],docs=[],rows=[],seq=0,page='home',nextToken=null,editProject=null,editDoc=null,editMaterial=null,editSale=null;
const busy=async(button,fn)=>{if(!button||button.disabled)return;button.disabled=true;const d=document.querySelector('dialog[open]');d?.querySelector('.dialog-error')?.remove();try{await fn()}catch(e){const msg=message(e);status(msg,'error');const dialog=document.querySelector('dialog[open]');if(dialog){const n=el('div','notice error dialog-error',msg);dialog.querySelector('form')?.append(n);n.scrollIntoView({block:'nearest'});}}finally{button.disabled=false}};
const views=['home','projects','planning','inbox','sales','materials','worklog','autopilot','projecttools','support','more'];
const active=t=>['accepted','planned','in_progress'].includes(t.workflow_status);
const num=v=>v===''||v==null?null:Number(v);
const val=id=>$(id).value;
const set=(id,v)=>{$(id).value=v??''};
const round=x=>Math.round((x+Number.EPSILON)*100)/100;
const dateOnly=x=>x?date(x):'Onbekend';
const local=x=>x?new Date(new Date(x).getTime()-new Date(x).getTimezoneOffset()*60000).toISOString().slice(0,16):'';
const iso=x=>x?new Date(x).toISOString():null;
const fmt=(x,c='EUR')=>x==null?'Onbekend':new Intl.NumberFormat('nl-NL',{style:'currency',currency:/^[A-Z]{3}$/.test(c)?c:'EUR'}).format(Number(x)||0);
const trim=(x,n=300)=>String(x||'').trim().slice(0,n);
const showOnly=x=>{for(const n of ['loading','auth','workspace'])$(n).hidden=n!==x;$('logout').hidden=x!=='workspace';$('mobileNav').hidden=x!=='workspace';};
const pageAllowed=p=>({projects:prefs.tasks!==false,planning:prefs.tasks!==false,inbox:prefs.emails!==false&&prefs.documents!==false,sales:prefs.invoices!==false&&prefs.finance!==false,materials:prefs.materials!==false,worklog:prefs.tasks!==false,projecttools:prefs.tasks!==false})[p]!==false;
const nav=(p,opts={})=>{if(!views.includes(p)||!pageAllowed(p))return;page=p;for(const id of views)$(id).hidden=id!==p;for(const b of document.querySelectorAll('[data-page]')){const on=b.dataset.page===p||b.dataset.page==='more'&&['sales','materials','worklog','autopilot','projecttools','support'].includes(p);if(b.closest('nav')||b.closest('aside')){b.classList.toggle('active',on);b.setAttribute('aria-current',on?'page':'false');}}if(opts.project)$('projectFilter').value=opts.project;if(opts.doc)$('docFilter').value=opts.doc;render();if(p==='projecttools')loadPhotos().catch(e=>status(message(e),'error'));window.scrollTo({top:0,behavior:'auto'});};
const query=async(q)=>{const {data,error}=await q;if(error)throw error;return data||[]};
const checkCurrent=(id,token)=>company?.id===id&&seq===token;
const list=(id,items,make,emptyText)=>$(id).replaceChildren(...(items.length?items.map(x=>make(x)):[empty(emptyText)]));
const badge=(label,kind='')=>el('span','pill '+kind,label);
const actions=(...children)=>{const n=el('div','actionline');n.append(...children);return n};
const details=(...items)=>{const n=el('div','labelled');for(const [label,value] of items){const x=el('div','small muted',label);x.append(el('b','',value));n.append(x)}return n};
const entry=(title,tag)=>{const n=el('article','entry');const h=el('div','row spread');h.append(el('h3','',title),tag);n.append(h);return n};
const docStatus=d=>({review:'Te controleren',pending:'Nieuw',processed:'Verwerkt',failed:'Mislukt'})[d.processing_status]||'Onbekend';
const salesStatus=s=>({draft:'Concept',sent:'Verzonden',accepted:'Akkoord',rejected:'Afgewezen',paid:'Betaald',open:'Openstaand',overdue:'Verlopen'})[s]||s||'Concept';
const choose=(sel,choices,selected)=>{const n=$(sel);n.replaceChildren(...choices.map(([v,t])=>{const o=el('option','',t);o.value=v;return o}));n.value=selected??'';};
const costFor=t=>docs.filter(d=>d.project_task_id===t.id&&d.document_type==='invoice'&&d.processing_status==='processed'&&d.currency==='EUR'&&d.total_amount!=null).reduce((s,d)=>s+Number(d.total_amount),0);
function taskCard(t,mini=false){const n=entry(t.title||'Project',badge(taskStatus(t.workflow_status),t.workflow_status==='completed'?'good':'warn'));n.append(el('p','meta',[t.supplier,t.location].filter(Boolean).join(' · ')||'Geen klant of locatie ingevuld'));if(t.planned_start)n.append(el('p','meta','Gepland: '+date(t.planned_start,true)));if(!mini){n.append(details(['Aanneemsom',fmt(t.price_amount)],['Verwerkte inkoop incl. btw',money(costFor(t))],['Begrote uren',t.estimated_hours??'—']));if(t.description)n.append(el('p','details',String(t.description).slice(0,200)));}n.append(actions(btn('Open project',()=>openProject(t))));return n}
function inboxCard(d,mini=false){const name=(d.document_type==='invoice'?'Inkoopfactuur':d.document_type==='offer'?'Ontvangen offerte':'Document')+(d.invoice_number?' '+d.invoice_number:'');const n=entry(name,badge(docStatus(d),d.processing_status==='processed'?'good':'warn'));n.append(el('p','meta',[d.supplier,d.file_name].filter(Boolean).join(' · ')||'Onbekende leverancier'),el('p','money',fmt(d.total_amount,d.currency)));if(!mini){n.append(details(['Documentdatum',dateOnly(d.document_date)],['Vervaldatum',dateOnly(d.due_date)],['Project',tasks.find(t=>t.id===d.project_task_id)?.title||'Niet gekoppeld']));if(d.extracted_data?.pdf_issue)n.append(el('p','small muted',d.extracted_data.pdf_issue));}n.append(actions(btn(d.processing_status==='processed'?'Bekijken / wijzigen':'Controleren',()=>openDoc(d),d.processing_status==='processed'?'secondary':'')));return n}
function salesCard(r){const d=r.data;const n=entry((d.type==='invoice'?'Factuur':'Offerte')+' '+(d.number||''),badge(salesStatus(d.status),['paid','accepted'].includes(d.status)?'good':'warn'));n.append(el('p','meta',[d.customer,d.subject].filter(Boolean).join(' · ')),el('p','money',money(d.total)),el('p','small muted','Datum: '+dateOnly(d.date)+' · Geldig/betalen tot: '+dateOnly(d.due_date)));const a=[];if(d.status==='draft'){a.push(btn('Concept wijzigen',()=>openSales(r)));a.push(btn('Verstuur via Gmail',()=>{if(!confirm('Dit document daadwerkelijk per e-mail versturen naar '+(d.email||'de klant')+'?'))return;const b=n.querySelector('[data-send]');busy(b,async()=>{if(!d.email)throw Error('Vul eerst het e-mailadres van de klant in.');await invoke('send-business-document',{company_id:company.id,document_id:r.id});await refresh();status('Document aangeboden aan de mailprovider.','ok');});},''));a[a.length-1].dataset.send='true';}const link=el('a','btn secondary','Volledig dashboard');link.href='../dashboard.html';a.push(link);n.append(actions(...a));return n}
function materialCard(r){const p=r.data;const low=Number(p.quantity)<=Number(p.minimum);const n=entry(p.name||'Materiaal',badge(low?'Lage voorraad':'Op voorraad',low?'warn':'good'));n.append(el('p','meta',[p.sku,p.category].filter(Boolean).join(' · ')),details(['Aantal',p.quantity??0],['Minimum',p.minimum??0],['Inkoop',money(p.cost_price)]),actions(btn('Voorraad wijzigen',()=>openMaterial(r))));return n}
function render(){if(!company)return;renderWork();renderAutomation();const planned=tasks.filter(t=>t.planned_start&&!['completed','rejected'].includes(t.workflow_status)).sort((a,b)=>new Date(a.planned_start)-new Date(b.planned_start));const upcoming=planned.filter(t=>new Date(t.planned_start)>=new Date());const review=docs.filter(d=>d.processing_status!=='processed');const sales=rows.filter(r=>['quote','invoice'].includes(r.data?.type));const materials=rows.filter(r=>r.data?.type==='product');
text('incomingCount',tasks.filter(t=>t.workflow_status==='incoming').length);text('activeCount',tasks.filter(active).length);text('plannedCount',upcoming.length);text('reviewCount',review.length);text('quotesCount',sales.filter(r=>r.data.type==='quote'&&['draft','sent'].includes(r.data.status)).length);text('invoicesTotal',money(sales.filter(r=>r.data.type==='invoice'&&['sent','open','overdue'].includes(r.data.status)).reduce((s,r)=>s+Number(r.data.total||0),0)));
list('homePlanning',upcoming.slice(0,3),t=>taskCard(t,true),'Geen komende planning. Plan een project in.');list('homeReview',review.slice(0,3),d=>inboxCard(d,true),'Geen documenten ter controle.');
const pf=val('projectFilter'),ps=val('projectSearch').toLowerCase();list('projectList',tasks.filter(t=>(pf==='all'||pf==='active'&&active(t)||pf===t.workflow_status)&&[t.title,t.supplier,t.location,t.description].join(' ').toLowerCase().includes(ps)),taskCard,'Geen projecten gevonden.');list('planningList',planned,taskCard,'Nog geen klussen ingepland.');
const df=val('docFilter'),ds=val('documentSearch').toLowerCase();list('inboxList',docs.filter(d=>(df==='all'||df==='review'&&d.processing_status!=='processed'||df===d.document_type||df===d.processing_status)&&[d.supplier,d.invoice_number,d.file_name].join(' ').toLowerCase().includes(ds)),inboxCard,'Geen documenten gevonden. Koppel Gmail en lees je mail uit.');
const ss=val('salesSearch').toLowerCase(),sf=val('salesFilter');list('salesList',sales.filter(r=>(sf==='all'||r.data.type===sf)&&[r.data.customer,r.data.number,r.data.subject].join(' ').toLowerCase().includes(ss)),salesCard,'Geen verkoopdocumenten. Maak een offerte of factuur.');const ms=val('materialSearch').toLowerCase(),mf=val('materialFilter');list('materialList',materials.filter(r=>(mf==='all'||Number(r.data.quantity)<=Number(r.data.minimum))&&[r.data.name,r.data.sku,r.data.category].join(' ').toLowerCase().includes(ms)),materialCard,'Geen materialen gevonden.');}
// Keep the familiar Optivio Bouw appearance until a platform admin explicitly enables custom branding.
function darkColor(hex){const rgb=hex.slice(1).match(/.{2}/g).map(x=>parseInt(x,16));const lum=a=>a.map(v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4}).reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],0);while(lum(rgb)>.17)for(let i=0;i<3;i++)rgb[i]=Math.floor(rgb[i]*.9);return '#'+rgb.map(v=>v.toString(16).padStart(2,'0')).join('')}
function applyPrefs(settings){
 prefs=settings?.feature_flags||{};
 const root=document.documentElement,custom=prefs.bouw_branding===true;
 root.removeAttribute('data-bouw-brand');root.style.removeProperty('--bouw-brand');root.style.removeProperty('--bouw-accent');
 $('logo').textContent=company?.name?.[0]||'O';
 const valid=v=>/^#[0-9a-f]{6}$/i.test(v||'');
 if(custom&&valid(settings?.primary_color)&&valid(settings?.accent_color)){
  root.dataset.bouwBrand='true';root.style.setProperty('--bouw-brand',darkColor(settings.primary_color));root.style.setProperty('--bouw-accent',darkColor(settings.accent_color));
  try{const u=new URL(settings.logo_url);if(u.protocol==='https:'){const img=el('img');img.alt='Bedrijfslogo';img.referrerPolicy='no-referrer';img.onerror=()=>{if(img.parentElement===$('logo'))$('logo').textContent=company?.name?.[0]||'O'};img.src=u.href;$('logo').replaceChildren(img)}}catch{}
 }
 for(const n of document.querySelectorAll('[data-page]'))n.hidden=!pageAllowed(n.dataset.page);
 for(const n of document.querySelectorAll('[data-new-project]'))n.hidden=!pageAllowed('projects');
 $('homePlanning').closest('section.card').hidden=!pageAllowed('planning');
 $('homeReview').closest('section.card').hidden=!pageAllowed('inbox');
 if(!pageAllowed(page))nav('home');
 const hero=$('home').querySelector('.project-hero p');hero.textContent=custom&&settings?.welcome_message?settings.welcome_message:'Beheer je bouwprojecten, afspraken en administratie op één plek.';
}
async function loadPrefs(){if(!company)return;const id=company.id,t=seq;const data=await query(db.from('company_settings').select('logo_url,primary_color,accent_color,welcome_message,feature_flags').eq('company_id',id).maybeSingle());if(checkCurrent(id,t))applyPrefs(data||{})}
async function refresh(){if(!company)return;const id=company.id,t=seq;try{const result=await Promise.all([query(db.from('company_tasks').select('id,title,description,supplier,location,workflow_status,status,task_type,priority,planned_start,planned_end,estimated_hours,price_amount,created_at').eq('company_id',id).order('created_at',{ascending:false}).limit(300)),query(db.from('company_documents').select('id,supplier,invoice_number,document_date,due_date,total_amount,amount_ex_vat,vat_amount,currency,file_name,document_type,processing_status,project_task_id,extracted_data,created_at').eq('company_id',id).order('created_at',{ascending:false}).limit(200)),query(db.from('company_data').select('id,data').eq('company_id',id).order('created_at',{ascending:false}).limit(500))]);if(!checkCurrent(id,t))return;[tasks,docs,rows]=result;render();text('lastSync','Bijgewerkt '+new Date().toLocaleTimeString('nl-NL',{hour:'2-digit',minute:'2-digit'}));}catch(e){if(!checkCurrent(id,t))return;tasks=[];docs=[];rows=[];render();text('lastSync','Niet bijgewerkt');throw e}}
async function gmailStatus(){if(!company)return;const id=company.id,t=seq;try{const data=await rpc(db,'get_gmail_connection_status',{p_company_id:id});if(!checkCurrent(id,t))return;const c=Array.isArray(data)?data[0]:data;const yes=!!c?.connected;gmailReady=yes;text('gmailStatus',yes?c.account_email:'Geen Gmail-account gekoppeld');text('gmailPill',yes?'Gekoppeld':'Niet gekoppeld');$('gmailPill').className='pill '+(yes?'good':'warn');text('connectMail',yes?'Opnieuw koppelen':'Gmail koppelen');$('syncMail').disabled=!yes;}catch(e){if(!checkCurrent(id,t))return;gmailReady=false;text('gmailStatus',message(e));text('gmailPill','Onbekend');$('syncMail').disabled=true}}
async function invoke(name,body){const {data,error}=await db.functions.invoke(name,{body});if(error){let detail;try{detail=await error.context?.json()}catch{}throw Error(detail?.error||error.message||'Verzoek mislukt.')}if(data?.error||data?.success===false)throw Error(data.error||data.message);return data}
async function sync(more=false){if(!company||mailRunning)return;mailRunning=true;const id=company.id,t=seq;try{const data=await invoke('super-worker',{company_id:id,page_token:more?nextToken:undefined});if(!checkCurrent(id,t))return;nextToken=data?.next_page_token||null;$('nextMail').hidden=!nextToken;text('syncResult','Nieuw: '+(data.invoices_created||0)+' facturen, '+(data.offers_created||0)+' offertes, '+(data.tasks_created||0)+' aanvragen. '+(data.duplicates||0)+' al bekend. '+(data.emails_skipped||0)+' niet toegevoegd.');await refresh();status('Mailimport afgerond. Controleer de nieuwe documenten.','ok')}finally{mailRunning=false}}
async function connect(){const win=window.open('about:blank','optivio-gmail');if(!win)throw Error('Sta pop-ups toe en probeer opnieuw.');try{const {data:{session},error}=await db.auth.getSession();if(error||!session)throw Error('Log opnieuw in.');const cfg=window.OPTIVIO_CONFIG;const res=await fetch(cfg.url+'/functions/v1/gmail-connect',{method:'POST',headers:{Authorization:'Bearer '+session.access_token,apikey:cfg.key,'Content-Type':'application/json'},body:JSON.stringify({company_id:company.id})});const data=await res.json();if(!res.ok)throw Error(data.error||'Gmail koppelen mislukt.');const u=new URL(data.auth_url);if(u.origin!=='https://accounts.google.com')throw Error('Ongeldige Google-inloglink.');win.location.href=u.href;status('Rond de koppeling af in het Google-venster.','ok');const timer=setInterval(()=>{if(win.closed){clearInterval(timer);gmailStatus()}},1200);setTimeout(()=>clearInterval(timer),180000)}catch(e){win.close();throw e}}
async function selectCompany(id){seq++;worklog=[];workError='';automation={};autoWorkers=[];autoJobs=[];supportRows=[];acceptances=[];autoLoadError='';gmailReady=false;photoToken++;$('assistAnswer').hidden=true;$('photoList').replaceChildren();company=companyList.find(c=>c.id===id);if(!company)return;tasks=[];docs=[];rows=[];applyPrefs(null);nextToken=null;$('nextMail').hidden=true;text('syncResult','');text('gmailStatus','Status controleren…');text('brandName',company.name);text('heroCompany',company.name.toUpperCase());$('logo').textContent=company.name[0]||'O';$('syncMail').disabled=true;nav('home');status('');const results=await Promise.allSettled([refresh(),gmailStatus(),loadPrefs(),loadWork(),loadAutomation()]);const failure=results.find(x=>x.status==='rejected');if(failure)status(message(failure.reason),'error');maybeAutoMail()}
function clear(){seq++;automation={};autoWorkers=[];autoJobs=[];supportRows=[];acceptances=[];autoLoadError='';gmailReady=false;photoToken++;pendingProject=null;acceptWork=null;for(const id of ['autoQueue','projectCalc','assignmentList','supportList','photoList'])$(id).replaceChildren();$('assistAnswer').hidden=true;$('autoSettingsForm').reset();$('supportForm').reset();$('acceptForm').reset();worklog=[];workError='';editWork=null;$('workList').replaceChildren();$('workForm').reset();company=null;companyList=[];tasks=[];docs=[];rows=[];applyPrefs(null);for(const d of document.querySelectorAll('dialog[open]'))d.close();for(const id of ['projectList','planningList','inboxList','salesList','materialList','homeReview','homePlanning'])$(id).replaceChildren();text('brandName','Optivio');$('logo').textContent='O'}
async function session(){const token=++seq;showOnly('loading');status('');try{const {data,error}=await db.auth.getSession();if(error)throw error;if(token!==seq)return;if(!data.session){clear();showOnly('auth');return}companyList=await rpc(db,'optivio_portal_staff_companies');if(token!==seq)return;showOnly('workspace');if(!companyList?.length){status('Je hebt geen eigenaar- of beheerrechten voor een bedrijf.','error');return}choose('company',companyList.map(c=>[c.id,c.name]),companyList[0].id);$('companyField').hidden=false;await selectCompany(companyList[0].id)}catch(e){if(token!==seq)return;showOnly('auth');status(message(e),'error')}}
function openProject(t=null){if(!company)return;editProject=t;for(const [id,v] of Object.entries({projectTitle:t?.title,projectCustomer:t?.supplier,projectLocation:t?.location,projectDescription:t?.description,projectStatus:t?.workflow_status||'incoming',projectPriority:t?.priority||'normal',projectStart:local(t?.planned_start),projectEnd:local(t?.planned_end),projectBudget:t?.price_amount,projectHours:t?.estimated_hours}))set(id,v);text('projectDialogTitle',t?'Project wijzigen':'Nieuw project');text('projectCost',t?'Verwerkte inkoopfacturen (incl. btw): '+money(costFor(t)):'');$('projectDialog').showModal()}
async function saveProject(){const id=company.id;let start=iso(val('projectStart')),end=iso(val('projectEnd'));if(end&&(!start||end<=start))throw Error('De eindtijd moet na de starttijd liggen.');let wf=val('projectStatus');if(wf==='planned'&&!start)throw Error('Vul de startdatum in.');if(!trim(val('projectTitle')))throw Error('Vul een projectnaam in.');const payload={title:trim(val('projectTitle'),160),supplier:trim(val('projectCustomer'),160)||null,location:trim(val('projectLocation'))||null,description:trim(val('projectDescription'),5000)||null,workflow_status:wf,priority:val('projectPriority'),planned_start:start,planned_end:end,price_amount:num(val('projectBudget')),estimated_hours:num(val('projectHours')),status:wf==='completed'?'done':wf==='in_progress'?'in_progress':'open'};let q=editProject?db.from('company_tasks').update(payload).eq('company_id',id).eq('id',editProject.id).select('id').single():db.from('company_tasks').insert({...payload,company_id:id,task_type:'job'}).select('id').single();await query(q);$('projectDialog').close();await refresh();status('Project opgeslagen.','ok')}
function openDoc(d){editDoc=d;for(const [k,v] of Object.entries({docType:d.document_type,docNumber:d.invoice_number,docSupplier:d.supplier,docDate:d.document_date,docDue:d.due_date,docNet:d.amount_ex_vat,docVat:d.vat_amount,docTotal:d.total_amount,docCurrency:d.currency||'EUR'}))set(k,v);choose('docProject',[['','Niet gekoppeld'],...tasks.map(t=>[t.id,t.title])],d.project_task_id||'');text('docSource',[d.file_name||'E-mailtekst',d.extracted_data?.source_subject,d.extracted_data?.pdf_issue].filter(Boolean).join(' · '));text('docExcerpt',d.extracted_data?.excerpt||'Geen uitgelezen tekst beschikbaar.');$('docDialog').showModal()}
async function saveDoc(processed){if(!editDoc||!$('docForm').reportValidity())return;const id=company.id;const total=num(val('docTotal')),net=num(val('docNet')),vat=num(val('docVat'));if(processed&&(!trim(val('docSupplier'))||total===null||!val('docDate')))throw Error('Vul leverancier, datum en totaalbedrag in voordat je verwerkt.');if(processed&&net!==null&&vat!==null&&Math.abs(net+vat-total)>.02)throw Error('Exclusief btw + btw is niet gelijk aan het totaal. Controleer de bedragen.');const payload={document_type:val('docType'),invoice_number:trim(val('docNumber'),120)||null,supplier:trim(val('docSupplier'),200)||null,document_date:val('docDate')||null,due_date:val('docDue')||null,amount_ex_vat:net,vat_amount:vat,total_amount:total,currency:val('docCurrency'),project_task_id:val('docProject')||null,processing_status:processed?'processed':'review',updated_at:new Date().toISOString()};await query(db.from('company_documents').update(payload).eq('company_id',id).eq('id',editDoc.id).select('id').single());$('docDialog').close();await refresh();status(processed?'Document verwerkt.':'Document bewaard voor controle.','ok')}
function openMaterial(r=null){editMaterial=r;const d=r?.data||{};for(const [id,v] of Object.entries({matName:d.name,matSku:d.sku,matCat:d.category,matQuantity:d.quantity??0,matMinimum:d.minimum??0,matCost:d.cost_price??0,matSell:d.sell_price??0}))set(id,v);$('materialDialog').showModal()}
async function saveMaterial(){const id=company.id;const payload={...editMaterial?.data,type:'product',name:trim(val('matName'),160),sku:trim(val('matSku'),80),category:trim(val('matCat'),80),quantity:num(val('matQuantity')),minimum:num(val('matMinimum')),cost_price:num(val('matCost')),sell_price:num(val('matSell')),updated_at:new Date().toISOString()};if(!payload.name||[payload.quantity,payload.minimum,payload.cost_price,payload.sell_price].some(x=>x===null||!Number.isFinite(x)||x<0))throw Error('Controleer de velden.');await query(editMaterial?db.from('company_data').update({data:payload}).eq('id',editMaterial.id).eq('company_id',id).select('id').single():db.from('company_data').insert({company_id:id,data:payload}).select('id').single());$('materialDialog').close();await refresh();status('Materiaal opgeslagen.','ok')}
function line(item={}){const row=el('div','line-row');for(const [cls,placeholder,value,type] of [['desc','Omschrijving',item.description||'','text'],['qty','Aantal',item.quantity??1,'number'],['price','Prijs €',item.unit_price??0,'number']]){const i=el('input',cls);i.placeholder=placeholder;i.setAttribute('aria-label',placeholder);i.value=value;i.type=type;if(type==='number'){i.min='0';i.step='.01';}i.addEventListener('input',totalSales);row.append(i)}const rem=el('button','','×');rem.type='button';rem.setAttribute('aria-label','Regel verwijderen');rem.onclick=()=>{row.remove();if(!$('salesLines').children.length)line();totalSales()};row.append(rem);$('salesLines').append(row);totalSales()}
function salesItems(){return [...$('salesLines').children].map(r=>({description:r.querySelector('.desc').value.trim(),quantity:Number(r.querySelector('.qty').value),unit:'stuks',unit_price:Number(r.querySelector('.price').value)})).filter(x=>x.description)}
function totalSales(){const items=salesItems(),subtotal=round(items.reduce((sum,i)=>sum+i.quantity*i.unit_price,0)),discount=Math.min(subtotal,Math.max(0,Number(val('salesDiscount'))||0)),vatRate=Number(val('salesVat'))||0,vat=round((subtotal-discount)*vatRate/100),total=round(subtotal-discount+vat);text('salesPreview','Subtotaal '+money(subtotal)+' · Btw '+money(vat)+' · Totaal '+money(total));return {items,subtotal,discount,vatRate,vat,total}}
const today=()=>new Date(Date.now()-new Date().getTimezoneOffset()*60000).toISOString().slice(0,10);
function numberSale(type){return (type==='invoice'?'FAC':'OFF')+'-'+new Date().getFullYear()+'-'+String(crypto.getRandomValues(new Uint32Array(1))[0]).slice(0,7);}
function openSales(r=null){pendingProject=null;editSale=r;$('salesType').disabled=!!r?.data?.optivio_project_id;const d=r?.data||{},due=new Date();due.setDate(due.getDate()+30);for(const [k,v] of Object.entries({salesType:d.type||'quote',salesNumber:d.number||numberSale('quote'),salesCustomer:d.customer,salesEmail:d.email,salesAddress:d.address,salesSubject:d.subject,salesDate:d.date||today(),salesDue:d.due_date||due.toISOString().slice(0,10),salesVat:d.vat_rate??21,salesDiscount:d.discount??0,salesNotes:d.notes}))set(k,v);$('salesLines').replaceChildren();for(const item of d.items?.length?d.items:[{}])line(item);totalSales();$('salesDialog').showModal()}
async function saveSales(){const id=company.id,t=totalSales();if(!t.items.length||t.items.some(i=>i.quantity<=0||i.unit_price<0||!Number.isFinite(i.quantity)||!Number.isFinite(i.unit_price)))throw Error('Voeg minimaal één geldige regel toe.');if((pendingProject||editSale?.data?.optivio_project_id)&&t.total<=0)throw Error('Controleer het overeengekomen bedrag. Een automatisch voorstel mag niet met nulbedrag worden opgeslagen.');if(val('salesDue')<val('salesDate'))throw Error('Vervaldatum moet na de documentdatum liggen.');const payload={...editSale?.data,...(pendingProject?{optivio_project_id:pendingProject}:{}),type:val('salesType'),number:trim(val('salesNumber'),80),customer:trim(val('salesCustomer'),160),email:trim(val('salesEmail'),254),address:trim(val('salesAddress')),subject:trim(val('salesSubject'),160),date:val('salesDate'),due_date:val('salesDue'),items:t.items,vat_rate:t.vatRate,discount:t.discount,subtotal:t.subtotal,vat_amount:t.vat,total:t.total,notes:trim(val('salesNotes'),2000),status:'draft',created_at:editSale?.data?.created_at||new Date().toISOString(),updated_at:new Date().toISOString()};await query(editSale?db.from('company_data').update({data:payload}).eq('company_id',id).eq('id',editSale.id).select('id').single():db.from('company_data').insert({company_id:id,data:payload}).select('id').single());$('salesDialog').close();await refresh();status('Concept opgeslagen. Controleer het voordat je verstuurt.','ok')}
// Only this app's worker is refreshed; the separate customer app is untouched.

const dayLocal=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Amsterdam',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const humanHours=m=>new Intl.NumberFormat('nl-NL',{maximumFractionDigits:2}).format(m/60)+' uur';
function renderWork(){
 if(!company)return;
 const current=val('workProjectFilter');
 choose('workProjectFilter',[['','Alle projecten'],...tasks.map(t=>[t.id,t.title])],current);
 if(!$('workProjectFilter').value)$('workProjectFilter').value='';
 text('loggedHours',humanHours(worklog.filter(w=>w.kind==='hours').reduce((n,w)=>n+w.minutes,0)));
 text('openOrders',worklog.filter(w=>w.kind==='order'&&w.state==='open').length);
 if(workError){$('workList').replaceChildren(empty(workError));return}
 const items=worklog.filter(w=>(val('workFilter')==='all'||w.kind===val('workFilter'))&&(!val('workProjectFilter')||w.project_id===val('workProjectFilter')));
 list('workList',items,w=>{
  const project=tasks.find(t=>t.id===w.project_id)?.title||'Project';
  const n=entry(project,badge(w.kind==='hours'?humanHours(w.minutes):w.state==='completed'?'Afgerond':'Open werkbon',w.state==='completed'?'good':'warn'));
  n.append(el('p','meta',dateOnly(w.work_date)+' · '+w.employee),el('p','details',w.description));
  if(w.materials)n.append(el('p','small muted','Materialen: '+w.materials));
  const acceptance=acceptances.find(a=>a.worklog_id===w.id);const controls=acceptance?[]:[btn('Wijzigen',()=>openWork(w),'secondary')];if(acceptance)n.append(el('p','small muted','Akkoord vastgelegd: '+acceptance.signer_name+' · '+date(acceptance.created_at,true)));if(w.kind==='order'&&w.state==='completed'&&!acceptance)controls.push(btn('Klant akkoord',()=>openAcceptance(w),'secondary'));
  if(w.kind==='order')controls.push(btn('Afdrukken / PDF',()=>printWork(w),'secondary'));
  n.append(actions(...controls));return n;
 },'Nog geen registraties. Voeg uren of een digitale werkbon toe.');
}
async function loadWork(){
 if(!company)return;const id=company.id,t=seq;
 try{const data=await query(db.from('optivio_worklog').select('id,project_id,kind,work_date,employee,minutes,description,materials,state').eq('company_id',id).order('work_date',{ascending:false}).order('created_at',{ascending:false}).limit(500));
 if(!checkCurrent(id,t))return;worklog=data;workError='';renderWork();renderAutomation()}
 catch(e){if(!checkCurrent(id,t))return;worklog=[];workError='Registraties laden mislukt: '+message(e);renderWork()}
}
function workFields(){const order=val('workKind')==='order';$('workHoursField').hidden=order;$('workHours').required=!order;$('workStateField').hidden=!order;$('workMaterialsField').hidden=!order}
function openWork(w=null){
 if(!company)return;if(!tasks.length){status('Maak eerst een project aan.','error');return}
 editWork=w;$('workForm').reset();text('workDialogTitle',w?'Registratie wijzigen':'Registratie maken');
 choose('workProject',tasks.map(t=>[t.id,t.title]),w?.project_id||tasks[0].id);
 set('workKind',w?.kind||'hours');$('workKind').disabled=!!w;$('workProject').disabled=!!w;
 set('workDate',w?.work_date||dayLocal());set('workEmployee',w?.employee||'');set('workHours',w?(w.minutes/60).toFixed(2):'');
 set('workDescription',w?.description||'');set('workMaterials',w?.materials||'');set('workState',w?.state||'open');workFields();$('workDialog').showModal()
}
async function saveWork(){
 if(!company)return;const id=company.id,t=seq,kind=val('workKind'),minutes=kind==='hours'?Math.round(Number(val('workHours'))*60):0;
 if(kind==='hours'&&(!Number.isInteger(minutes)||minutes<1||minutes>1440))throw Error('Vul tussen 1 minuut en 24 uur in.');
 const payload={work_date:val('workDate'),employee:trim(val('workEmployee'),120),minutes,description:trim(val('workDescription'),3000),materials:kind==='order'?trim(val('workMaterials'),2000):'',state:kind==='order'?val('workState'):'completed'};
 if(!payload.employee||!payload.description||!payload.work_date)throw Error('Vul medewerker, datum en werkzaamheden in.');
 await query(editWork?db.from('optivio_worklog').update(payload).eq('company_id',id).eq('id',editWork.id).select('id').single():db.from('optivio_worklog').insert({...payload,company_id:id,project_id:val('workProject'),kind}).select('id').single());
 if(!checkCurrent(id,t))return;$('workDialog').close();await loadWork();status('Registratie opgeslagen.','ok')
}
function printWork(w){
 const approval=acceptances.find(a=>a.worklog_id===w.id),snapshot=approval?.snapshot;
 const win=window.open('','_blank');if(!win){status('Sta pop-ups toe om de werkbon af te drukken.','error');return}
 const d=win.document;d.title='Werkbon';d.body.style.cssText='font:16px system-ui;margin:45px;color:#142c40;white-space:pre-wrap';
 const add=(tag,txt)=>{const a=d.createElement(tag);a.textContent=txt;d.body.append(a)};
 add('h1','Werkbon · '+company.name);add('p','Project: '+(snapshot?.project||tasks.find(t=>t.id===w.project_id)?.title||'Project'));add('p','Datum: '+dateOnly(w.work_date)+'\nMedewerker: '+w.employee+'\nStatus: '+(w.state==='completed'?'Afgerond':'Open'));add('h2','Werkzaamheden');add('p',w.description);add('h2','Materialen / opmerkingen');add('p',w.materials||'—');add('p','Werkbonnummer: '+w.id);if(approval)add('p','Akkoord op locatie: '+approval.signer_name+' · '+date(approval.created_at,true));win.opener=null;win.focus();win.print()
}
function exportWork(){
 const csv=x=>{let v=String(x??'');if(/^[=+\-@\t\r]/.test(v))v="'"+v;return '"'+v.replace(/"/g,'""')+'"'};
 const table=[['Datum','Project','Medewerker','Type','Minuten','Werkzaamheden','Materialen','Status'],...worklog.map(w=>[w.work_date,tasks.find(t=>t.id===w.project_id)?.title||'',w.employee,w.kind,w.minutes,w.description,w.materials,w.state])];
 const url=URL.createObjectURL(new Blob(['\ufeff'+table.map(r=>r.map(csv).join(';')).join('\r\n')],{type:'text/csv;charset=utf-8'}));const a=el('a');a.href=url;a.download='optivio-registraties.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)
}

let automation={},autoWorkers=[],autoJobs=[],supportRows=[],acceptances=[],autoLoadError='',gmailReady=false,mailRunning=false,pendingProject=null,acceptWork=null,photoToken=0;
const validEmail=x=>/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(x||''));
const extractContact=x=>{const s=String(x||'');const m=s.match(/<([^<>]+)>\s*$/);const email=m?.[1]||s;return {name:m?s.slice(0,m.index).trim().replace(/^"|"$/g,'')||email:s,email:validEmail(email)?email:''}};
const dateDue=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&x<dayLocal();
const currentProject=()=>tasks.find(t=>t.id===val('toolsProject'));
function calcFor(t){
 const invoices=docs.filter(d=>d.project_task_id===t.id&&d.document_type==='invoice'&&d.processing_status==='processed');
 const eligible=invoices.filter(d=>d.currency==='EUR'&&d.amount_ex_vat!==null&&Number.isFinite(Number(d.amount_ex_vat)));
 const materials=eligible.reduce((n,d)=>n+Number(d.amount_ex_vat),0);
 const hours=worklog.filter(w=>w.project_id===t.id&&w.kind==='hours').reduce((n,w)=>n+w.minutes,0)/60;
 const rate=automation.labor_cost==null?null:Number(automation.labor_cost);
 const labor=rate==null?null:hours*rate;
 const costs=labor==null?null:materials+labor;
 const margin=automation.margin_pct==null?null:Number(automation.margin_pct);
 return {materials,hours,labor,costs,missing:invoices.length-eligible.length,price:costs!=null&&margin!=null&&margin<100?costs/(1-margin/100):null};
}
function linkedSale(t,type){return rows.find(r=>r.data?.optivio_project_id===t.id&&r.data?.type===type)}
function nextActions(){
 const a=[];
 if(prefs.tasks!==false&&prefs.invoices!==false&&prefs.finance!==false){
  for(const t of tasks){if(t.workflow_status==='incoming'&&!linkedSale(t,'quote'))a.push({name:'Offertevoorstel: '+t.title,sub:'Aanvraag ontvangen · klant en project alvast ingevuld',kind:'Voorbereid',fn:()=>prepareSale(t,'quote')});if(t.workflow_status==='completed'&&!linkedSale(t,'invoice'))a.push({name:'Factuurvoorstel: '+t.title,sub:'Project afgerond · controleer prestaties en bedrag',kind:'Voorbereid',fn:()=>prepareSale(t,'invoice')});}
 }
 if(prefs.emails!==false&&prefs.documents!==false)for(const d of docs.filter(d=>d.processing_status!=='processed'))a.push({name:'Document controleren: '+(d.supplier||d.file_name||'Onbekend'),sub:'Controleer herkende gegevens voordat je verwerkt',kind:'Controle',fn:()=>openDoc(d)});
 for(const r of rows.filter(r=>prefs.finance!==false&&prefs.invoices!==false&&['quote','invoice'].includes(r.data?.type))){const d=r.data;if(d.status==='draft')a.push({name:'Concept: '+(d.number||d.subject||'Document'),sub:'Klaar voor inhoudelijke controle',kind:'Concept',fn:()=>openSales(r)});else if(d.type==='invoice'&&['sent','open','overdue'].includes(d.status)&&dateDue(d.due_date))a.push({name:'Factuur opvolgen: '+d.number,sub:(d.customer||'Klant')+' · '+money(d.total)+' · vervallen '+dateOnly(d.due_date),kind:'Opvolgen',fn:()=>openReminder(d)});else if(d.type==='quote'&&d.status==='sent'&&dateDue(d.due_date))a.push({name:'Offerte opvolgen: '+d.number,sub:(d.customer||'Klant')+' · geldigheid verstreken',kind:'Opvolgen',fn:()=>openReminder(d)});}
 if(prefs.tasks!==false)for(const t of tasks.filter(t=>active(t)&&!t.planned_start))a.push({name:'Planning: '+t.title,sub:'Nog geen startdatum',kind:'Inplannen',fn:()=>openProject(t)});
 if(prefs.materials!==false)for(const r of rows.filter(r=>r.data?.type==='product'&&Number(r.data.quantity)<=Number(r.data.minimum)))a.push({name:'Voorraad: '+r.data.name,sub:'Aantal '+r.data.quantity+' · minimum '+r.data.minimum,kind:'Bijbestellen',fn:()=>openMaterial(r)});
 return a;
}
function openReminder(d){
 if(!validEmail(d.email)){status('Dit document heeft geen geldig klant-e-mailadres. Voeg dit eerst toe in het volledige dashboard.','error');return}
 const invoice=d.type==='invoice';
 const subject=(invoice?'Herinnering factuur ':'Even terugkomen op offerte ')+(d.number||'');
 const body='Goedendag '+(d.customer||'')+',\n\n'+(invoice?'Volgens onze administratie staat deze factuur nog open. Wilt u controleren of de betaling al is uitgevoerd?':'We willen graag even terugkomen op onze offerte. Heeft u nog vragen of kunnen we iets voor u betekenen?')+'\n\nMet vriendelijke groet,\n'+company.name;
 // User explicitly opens a draft; no automatic sending or disclosure to other services.
 if(confirm('Controleer eerst of de status nog klopt. Een e-mailconcept openen voor '+d.email+'? Je verstuurt het zelf.'))location.href='mailto:'+encodeURIComponent(d.email)+'?subject='+encodeURIComponent(subject)+'&body='+encodeURIComponent(body)
}
function renderAutomation(){
 if(!company)return;const queue=nextActions();text('homeAutoSummary',queue.length+' voorgestelde '+(queue.length===1?'actie':'acties')+' op basis van je bedrijfsgegevens.');text('autoActionCount',queue.length);
 text('autoMailBadge',automation.auto_mail?(gmailReady?'Actief':'Gmail koppelen'):'Uit');
 list('autoQueue',queue.slice(0,100),a=>{const n=entry(a.name,badge(a.kind,a.kind==='Voorbereid'?'good':'warn'));n.append(el('p','meta',a.sub),actions(btn(a.kind==='Voorbereid'?'Controleer voorstel':'Open actie',a.fn)));return n},'Alles bijgewerkt. Nieuwe acties verschijnen hier vanzelf.');
 renderProjectTools();renderSupport();if(autoLoadError)text('autoImportStatus','Instellingen niet geladen: '+autoLoadError)
}
function prepareSale(t,type){
 const existing=linkedSale(t,type);if(existing){openSales(existing);return}
 openSales();pendingProject=t.id;set('salesType',type);$('salesType').disabled=true;set('salesNumber',numberSale(type));
 const contact=extractContact(t.supplier);set('salesCustomer',contact.name);set('salesEmail',contact.email);set('salesSubject',t.title);set('salesNotes','Voorbereid uit project '+t.title+'. Controleer klant, scope, bedragen en btw.');
 $('salesLines').replaceChildren();const original=type==='invoice'?linkedSale(t,'quote')?.data:null;
 if(original&&original.status==='accepted'&&Array.isArray(original.items)&&original.items.length){for(const i of original.items)line(i);set('salesCustomer',original.customer||contact.name);set('salesEmail',original.email||contact.email);set('salesAddress',original.address||'');set('salesVat',original.vat_rate??21);set('salesDiscount',original.discount??0)}
 else {line({description:t.title,quantity:1,unit_price:0})}
 totalSales();status('Voorstel voorbereid. Controleer en vul het overeengekomen bedrag in voordat je opslaat.','ok')
}
async function loadAutomation(){
 if(!company)return;const id=company.id,t=seq;
 try{
 const [settings,workers,jobs,tickets,accepts]=await Promise.all([
 query(db.from('optivio_automation_settings').select('*').eq('company_id',id).maybeSingle()),
 query(db.from('optivio_field_workers').select('user_id,display_name,enabled').eq('company_id',id).limit(300)),
 query(db.from('optivio_field_jobs').select('id,project_id,worker_id').eq('company_id',id).limit(500)),
 query(db.from('optivio_support').select('*').eq('company_id',id).order('created_at',{ascending:false}).limit(100)),
 query(db.from('optivio_work_acceptances').select('id,worklog_id,signer_name,created_at,snapshot').eq('company_id',id).limit(500))
 ]);
 if(!checkCurrent(id,t))return;automation=settings?.company_id?settings:{};autoWorkers=workers;autoJobs=jobs;supportRows=tickets;acceptances=accepts;autoLoadError='';
 $('autoMail').checked=!!automation.auto_mail;set('autoLabor',automation.labor_cost);set('autoMargin',automation.margin_pct);text('autoImportStatus',automation.last_auto_import?'Laatste poging: '+date(automation.last_auto_import,true)+' · '+(automation.last_auto_result||'Wacht op resultaat'):'Gmail koppelen en toestemming geven blijft nodig. Maximaal 10 recente relevante mails per import; alleen terwijl de app open is.');render();
 }catch(e){if(!checkCurrent(id,t))return;autoLoadError=message(e);renderAutomation()}
}
async function saveAutomation(){
 const id=company.id,t=seq;
 const rate=num(val('autoLabor')),margin=num(val('autoMargin'));
 if(rate!==null&&(rate<0||rate>10000)||margin!==null&&(margin<0||margin>99))throw Error('Controleer interne uurkost en marge.');
 await query(db.from('optivio_automation_settings').upsert({company_id:id,auto_mail:$('autoMail').checked,labor_cost:rate,margin_pct:margin},{onConflict:'company_id'}).select('company_id').single());
 if(!checkCurrent(id,t))return;await loadAutomation();status('Instellingen opgeslagen.','ok');maybeAutoMail()
}
async function maybeAutoMail(){
 if(!company||document.hidden||!automation.auto_mail||!gmailReady||mailRunning||!pageAllowed('inbox'))return;
 const id=company.id,t=seq;try{const yes=await rpc(db,'optivio_claim_mail_import',{p_company:id});if(!checkCurrent(id,t)||!yes)return;await sync(false);if(checkCurrent(id,t)){const result=$('syncResult').textContent||'Automatische import afgerond. Controleer documenten.';await query(db.from('optivio_automation_settings').update({last_auto_success:new Date().toISOString(),last_auto_result:result}).eq('company_id',id).select('company_id').single());await loadAutomation()}}catch(e){if(checkCurrent(id,t)){text('autoImportStatus','Automatische import niet afgerond: '+message(e));await db.from('optivio_automation_settings').update({last_auto_result:'Import mislukt. Controleer Gmail-koppeling.'}).eq('company_id',id)}}
}
function answerQuestion(s){
 const q=s.toLowerCase(),a=nextActions(),sales=rows.filter(r=>prefs.finance!==false&&prefs.invoices!==false&&['quote','invoice'].includes(r.data?.type));
 let result;
 if(/offert/.test(q))result=sales.filter(r=>r.data.type==='quote'&&['draft','sent'].includes(r.data.status)).map(r=>[r.data.number,r.data.customer,salesStatus(r.data.status),money(r.data.total)].filter(Boolean).join(' · ')).join('\n')||'Geen open offertes in de opgehaalde gegevens.';
 else if(/factur|omzet|betaal/.test(q)){const open=sales.filter(r=>r.data.type==='invoice'&&['sent','open','overdue'].includes(r.data.status));result='Open verkoopfacturen (opgehaalde gegevens): '+open.length+' · '+money(open.reduce((n,r)=>n+Number(r.data.total||0),0))+'\n'+open.map(r=>r.data.number+' · '+r.data.customer+' · '+money(r.data.total)).join('\n')}
 else if(/plan|klus|agenda/.test(q)){result=prefs.tasks===false?'Planning is niet actief.':tasks.filter(t=>t.planned_start&&active(t)).sort((a,b)=>a.planned_start.localeCompare(b.planned_start)).slice(0,10).map(t=>t.title+' · '+date(t.planned_start,true)).join('\n')||'Geen geplande actieve klussen.'}
 else if(/uren|medewerker/.test(q)){result='Geregistreerde uren (laatste 500 regels): '+humanHours(worklog.filter(w=>w.kind==='hours').reduce((n,w)=>n+w.minutes,0));}
 else if(/voorraad|materia/.test(q)){result=rows.filter(r=>prefs.materials!==false&&r.data?.type==='product'&&Number(r.data.quantity)<=Number(r.data.minimum)).map(r=>r.data.name+' · '+r.data.quantity+' resterend').join('\n')||'Geen lage voorraad gevonden in de opgehaalde gegevens.'}
 else if(/actie|vandaag|doen|overzicht|openstaand/.test(q))result=a.length+' acties klaar:\n'+a.slice(0,12).map(x=>x.name).join('\n');
 else result='Ik kan lokaal vragen beantwoorden over offertes, openstaande facturen, planning, geregistreerde uren, voorraad en de actielijst. Kies één onderwerp.';
 text('assistAnswer',result);$('assistAnswer').hidden=false
}
function renderProjectTools(){
 if(!company)return;const old=val('toolsProject');choose('toolsProject',tasks.map(t=>[t.id,t.title]),old||tasks[0]?.id);if(!val('toolsProject')&&tasks.length)set('toolsProject',tasks[0].id);
 const project=currentProject(),w=autoWorkers.filter(w=>w.enabled);
 choose('assignWorker',w.map(x=>[x.user_id,x.display_name]),val('assignWorker')||w[0]?.user_id);if(!val('assignWorker')&&w.length)set('assignWorker',w[0].user_id);
 $('assignSubmit').disabled=!project||!w.length;$('photoUpload').disabled=!project;
 if(!project){$('projectCalc').replaceChildren(empty('Maak eerst een project aan.'));$('assignmentList').replaceChildren();return}
 const c=calcFor(project);$('projectCalc').replaceChildren(details(['Gekoppelde inkoop excl. btw',money(c.materials)],['Geregistreerde uren',humanHours(c.hours*60)],['Interne arbeidskosten',c.labor===null?'Uurkost instellen':money(c.labor)],['Bekende kosten',c.costs===null?'Onvolledig':money(c.costs)],['Indicatieve verkoopprijs excl. btw',c.price===null?'Marge en uurkost instellen':money(c.price)],['Inkoop zonder bruikbare nettowaarde',c.missing]));
 const jobs=autoJobs.filter(j=>j.project_id===project.id);
 list('assignmentList',jobs,j=>{const n=entry(autoWorkers.find(w=>w.user_id===j.worker_id)?.display_name||'Medewerker',badge('Toegewezen','good'));n.append(actions(btn('Ontkoppelen',()=>{if(!confirm('Deze projecttoewijzing intrekken?'))return;busy(n.querySelector('button'),async()=>{await query(db.from('optivio_field_jobs').delete().eq('id',j.id).eq('company_id',company.id).select('id').single());await loadAutomation()})},'secondary')));return n},'Nog geen medewerkers toegewezen.');
}
async function assignWorker(){
 const p=currentProject(),id=company.id,t=seq;if(!p||!val('assignWorker'))throw Error('Kies een project en medewerker.');
 await query(db.from('optivio_field_jobs').insert({company_id:id,project_id:p.id,worker_id:val('assignWorker')}).select('id').single());if(checkCurrent(id,t)){await loadAutomation();status('Medewerker ingepland.','ok')}
}
async function loadPhotos(){
 const p=currentProject(),id=company?.id,token=++photoToken;$('photoList').replaceChildren();if(!id||!p)return;
 const path=id+'/'+p.id;const {data,error}=await db.storage.from('optivio-project-photos').list(path,{limit:100,sortBy:{column:'created_at',order:'desc'}});
 if(token!==photoToken||company?.id!==id||currentProject()?.id!==p.id)return;if(error){$('photoList').replaceChildren(empty('Foto’s laden mislukt: '+message(error)));return}
 list('photoList',data||[],f=>{const n=entry(f.name.replace(/^[a-f0-9-]{36}-/,''),badge('Privé','good'));const b=btn('Bekijken',()=>busy(b,async()=>{const {data,error}=await db.storage.from('optivio-project-photos').createSignedUrl(path+'/'+f.name,60);if(error)throw error;const link=el('a','btn secondary','Open foto (60 sec)');link.href=data.signedUrl;link.target='_blank';link.rel='noopener noreferrer';n.append(link)}));n.append(actions(b,btn('Verwijderen',()=>{if(!confirm('Deze foto definitief verwijderen?'))return;busy(b,async()=>{const {error}=await db.storage.from('optivio-project-photos').remove([path+'/'+f.name]);if(error)throw error;await loadPhotos()})},'secondary')));return n},'Nog geen foto’s bij dit project.');
}
async function uploadPhoto(){
 const p=currentProject(),id=company?.id,t=seq,f=$('photoFile').files[0];if(!p||!id||!f)throw Error('Selecteer een project en foto.');
 if(!['image/jpeg','image/png','image/webp'].includes(f.type)||f.size>5242880)throw Error('Kies een JPG, PNG of WebP van maximaal 5 MB.');
 const name=crypto.randomUUID()+'-'+f.name.replace(/[^a-zA-Z0-9._-]/g,'_').slice(-80);
 const {error}=await db.storage.from('optivio-project-photos').upload(id+'/'+p.id+'/'+name,f,{contentType:f.type,upsert:false});if(error)throw error;if(checkCurrent(id,t)){set('photoFile','');await loadPhotos();status('Foto toegevoegd.','ok')}
}
function renderSupport(){if(!company)return;list('supportList',supportRows,t=>{const n=entry(t.subject,badge({open:'Open',in_progress:'In behandeling',resolved:'Opgelost'}[t.state],t.state==='resolved'?'good':'warn'));n.append(el('p','meta',date(t.created_at)),el('p','details',t.description));if(t.answer)n.append(el('p','details','Antwoord Optivio: '+t.answer));return n},'Nog geen supportvragen.')}
async function saveSupport(){const id=company.id,t=seq;const subject=trim(val('supportSubject'),160),description=trim(val('supportDescription'),3000);if(!subject||!description)throw Error('Vul onderwerp en vraag in.');await query(db.from('optivio_support').insert({company_id:id,subject,description}).select('id').single());if(checkCurrent(id,t)){$('supportForm').reset();await loadAutomation();status('Vraag toegevoegd aan Optivio Control.','ok')}}
const acceptanceStatement='Ik bevestig dat ik deze werkbon heb gezien en akkoord ben met de beschreven werkzaamheden.';
function openAcceptance(w){acceptWork=w;$('acceptForm').reset();text('acceptPreview',projectNameFor(w.project_id)+'\n'+dateOnly(w.work_date)+' · '+w.employee+'\n'+w.description+'\n'+(w.materials||''));$('acceptDialog').showModal()}
function projectNameFor(id){return tasks.find(t=>t.id===id)?.title||'Project'}
async function saveAcceptance(){const id=company.id,t=seq;if(!acceptWork||!$('acceptConfirm').checked||!trim(val('acceptName'),120))throw Error('Laat de klant het akkoord zelf bevestigen.');await query(db.from('optivio_work_acceptances').insert({company_id:id,worklog_id:acceptWork.id,signer_name:trim(val('acceptName'),120),statement:acceptanceStatement,snapshot:{project_id:acceptWork.project_id,project:projectNameFor(acceptWork.project_id),date:acceptWork.work_date,employee:acceptWork.employee,description:acceptWork.description,materials:acceptWork.materials}}).select('id').single());if(checkCurrent(id,t)){$('acceptDialog').close();await loadAutomation();status('Akkoord vastgelegd met een onveranderlijke werkbonsnapshot.','ok')}}
function accountingExport(){
 const esc=x=>{let v=String(x??'');if(/^[=+\-@\t\r]/.test(v))v="'"+v;return '"'+v.replace(/"/g,'""')+'"'};
 const table=[['Type','Nummer','Datum','Relatie','Netto','Btw','Totaal','Valuta','Status'],...docs.filter(d=>d.document_type==='invoice'&&d.processing_status==='processed').map(d=>['inkoop',d.invoice_number,d.document_date,d.supplier,d.amount_ex_vat,d.vat_amount,d.total_amount,d.currency,d.processing_status]),...rows.filter(r=>r.data?.type==='invoice'&&r.data.status!=='draft').map(r=>{const d=r.data;return ['verkoop',d.number,d.date,d.customer,Number(d.subtotal||0)-Number(d.discount||0),d.vat_amount,d.total,'EUR',d.status]})];
 const url=URL.createObjectURL(new Blob(['\ufeff'+table.map(r=>r.map(esc).join(';')).join('\r\n')],{type:'text/csv;charset=utf-8'}));const a=el('a');a.href=url;a.download='optivio-boekhouding.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)
}

function setupApp(){
  let prompt;const b=$('installButton');
  window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();prompt=e;b.hidden=false});
  b.onclick=async()=>{if(prompt){await prompt.prompt();await prompt.userChoice;prompt=null;b.hidden=true}};
  window.addEventListener('appinstalled',()=>{b.hidden=true});
  const goLatest=()=>{const u=new URL('./index.html',location.href);u.searchParams.set('update',Date.now());location.replace(u.href)};
  $('applyUpdate').onclick=goLatest;
  $('versionRefresh').onclick=e=>{e.preventDefault();goLatest()};
  if(!('serviceWorker' in navigator))return;
  let previous=navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange',()=>{
    if(previous)$('appUpdate').hidden=false;
    previous=navigator.serviceWorker.controller;
  });
  const register=navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'});
  const check=()=>register.then(r=>r.update()).catch(()=>{});
  check();
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)check()});
}
try{db=client();setupApp();setInterval(maybeAutoMail,300000);$('autoRefresh').onclick=()=>busy($('autoRefresh'),async()=>{await refresh();await loadWork();await loadAutomation();await gmailStatus();maybeAutoMail()});$('autoSettingsForm').onsubmit=e=>{e.preventDefault();busy($('saveAutoSettings'),saveAutomation)};$('assistForm').onsubmit=e=>{e.preventDefault();answerQuestion(val('assistQuestion'))};for(const b of document.querySelectorAll('[data-assist]'))b.onclick=()=>{set('assistQuestion',b.dataset.assist);answerQuestion(b.dataset.assist)};$('toolsProject').onchange=()=>{renderProjectTools();loadPhotos().catch(e=>status(message(e),'error'))};$('photoRefresh').onclick=()=>busy($('photoRefresh'),loadPhotos);$('photoForm').onsubmit=e=>{e.preventDefault();busy($('photoUpload'),uploadPhoto)};$('assignForm').onsubmit=e=>{e.preventDefault();busy($('assignSubmit'),assignWorker)};$('supportForm').onsubmit=e=>{e.preventDefault();busy($('supportSubmit'),saveSupport)};$('acceptForm').onsubmit=e=>{e.preventDefault();busy($('acceptSubmit'),saveAcceptance)};$('exportAccounting').onclick=accountingExport;$('newWorklog').onclick=()=>openWork();$('workKind').onchange=workFields;$('workFilter').onchange=renderWork;$('workProjectFilter').onchange=renderWork;$('workExport').onclick=exportWork;$('workForm').onsubmit=e=>{e.preventDefault();busy($('saveWork'),saveWork)};$('authForm').onsubmit=e=>{e.preventDefault();busy($('login'),async()=>{const {error}=await db.auth.signInWithPassword({email:val('email').trim(),password:val('password')});if(error)throw error;set('password','');await session()})};$('logout').onclick=()=>busy($('logout'),async()=>{clear();const {error}=await db.auth.signOut({scope:'local'});showOnly('auth');if(error)throw error;status('Uitgelogd.','ok')});$('company').onchange=()=>selectCompany(val('company'));for(const n of document.querySelectorAll('[data-page]'))n.onclick=()=>nav(n.dataset.page,{project:n.dataset.projectFilter,doc:n.dataset.docFilter});for(const n of document.querySelectorAll('[data-new-project]'))n.onclick=()=>openProject();for(const n of document.querySelectorAll('[data-close]'))n.onclick=()=>$(n.dataset.close).close();for(const id of ['projectSearch','projectFilter','documentSearch','docFilter','salesSearch','salesFilter','materialSearch','materialFilter'])$(id).oninput=render;for(const id of ['refresh','moreRefresh'])$(id).onclick=()=>busy($(id),async()=>{await refresh();await gmailStatus();await loadPrefs();await loadWork();status('Bijgewerkt.','ok')});$('connectMail').onclick=()=>busy($('connectMail'),connect);$('syncMail').onclick=()=>busy($('syncMail'),()=>sync(false));$('nextMail').onclick=()=>busy($('nextMail'),()=>sync(true));$('projectForm').onsubmit=e=>{e.preventDefault();busy($('saveProject'),saveProject)};$('docForm').onsubmit=e=>{e.preventDefault();busy($('approveDoc'),()=>saveDoc(true))};$('saveReview').onclick=()=>busy($('saveReview'),()=>saveDoc(false));$('newMaterial').onclick=()=>openMaterial();$('materialForm').onsubmit=e=>{e.preventDefault();busy($('saveMaterial'),saveMaterial)};$('newSales').onclick=()=>openSales();$('addLine').onclick=()=>line();$('salesVat').oninput=totalSales;$('salesDiscount').oninput=totalSales;$('salesType').onchange=()=>{if(!editSale)set('salesNumber',numberSale(val('salesType')))};$('salesForm').onsubmit=e=>{e.preventDefault();busy($('saveSales'),saveSales)};document.addEventListener('visibilitychange',()=>{if(!document.hidden&&company){gmailStatus();refresh().catch(e=>status(message(e),'error'));loadPrefs().catch(()=>{});loadWork().catch(()=>{});loadAutomation().then(maybeAutoMail).catch(()=>{});}});await session()}catch(e){$('loading').hidden=true;status(message(e),'error')}
})();
