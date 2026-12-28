'use strict';
(()=>{
const $=id=>document.getElementById(id);
const el=(tag,cls,txt)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(txt!==undefined)n.textContent=String(txt??'');return n};
const text=(id,txt)=>{$(id).textContent=String(txt??'')},val=id=>$(id).value,set=(id,v)=>{$(id).value=v??''};
const svgPaths={
 overview:'<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
 companies:'<rect x="3" y="7" width="18" height="14" rx="1"/><path d="M8 7V3h8v4M7 11h2m6 0h2m-10 4h2m6 0h2m-6 6v-4h2v4"/>',
 subscriptions:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18M7 15h3"/>',
 payments:'<rect x="3" y="6" width="18" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6 12h.01M18 12h.01"/>',
 activity:'<path d="M3 12h4l3-7 4 14 3-7h4"/>',
 system:'<path d="M12 3 3.5 7v5c0 5 5.5 8.5 8.5 10 3-1.5 8.5-5 8.5-10V7L12 3Z"/><path d="m8 12 3 3 5-6"/>',
 external:'<path d="M13 5h6v6m0-6-9 9"/><path d="M19 14v5H5V5h5"/>',
 download:'<path d="M12 3v12m-5-5 5 5 5-5M4 17v4h16v-4"/>',
 logout:'<path d="M10 17l5-5-5-5m5 5H3m11-8h6v16h-6"/>',
 refresh:'<path d="M20 10a8 8 0 1 0-2 8M20 4v6h-6"/>',
 plus:'<path d="M12 5v14M5 12h14"/>',
 more:'<circle cx="5" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/>',
 users:'<circle cx="9" cy="8" r="3"/><path d="M3 20v-3a6 6 0 0 1 12 0v3M16 5a3 3 0 0 1 0 6m5 9v-3a5 5 0 0 0-4-4"/>',
 mail:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
 clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'
};
const fillIcon=(n,k)=>{if(!svgPaths[k])return;n.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+svgPaths[k]+'</svg>'};
for(const n of document.querySelectorAll('[data-icon]'))fillIcon(n,n.dataset.icon);
const icon=k=>{const n=el('span');fillIcon(n,k);return n};
const button=(label,fn,cls='secondary')=>{const n=el('button','btn '+cls,label);n.type='button';n.onclick=()=>fn(n);return n};
const details=(name,sub)=>{const n=el('div','main-text');n.append(el('b','',name));if(sub)n.append(el('small','',sub));return n};
const money=c=>new Intl.NumberFormat('nl-NL',{style:'currency',currency:'EUR'}).format((Number(c)||0)/100);
const cents=v=>Math.round(Number(v)*100);
const day=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Amsterdam',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const fmtDate=(v,withTime=false)=>v?new Date(String(v).length===10?v+'T12:00:00':v).toLocaleString('nl-NL',{dateStyle:'medium',...(withTime?{timeStyle:'short'}:{})}):'—';
const statuses={unconfigured:'Nog instellen',trial:'Proefperiode',active:'Actief',paused:'Gepauzeerd',cancelled:'Gestopt'};
const roleLabels={owner:'Eigenaar',admin:'Beheerder',member:'Medewerker'};
const actionLabels={company_created:'Bedrijf toegevoegd',company_updated:'Bedrijf bijgewerkt',settings_updated:'Huisstijl gewijzigd',member_added:'Gebruiker gekoppeld',member_role:'Gebruikersrol gewijzigd',member_removed:'Toegang ingetrokken',payment_recorded:'Ontvangst geregistreerd',payment_void:'Ontvangst gecorrigeerd'};
const featureLabels={tasks:'Projecten en planning',emails:'Gmail',documents:'Documentcontrole',invoices:'Offertes en facturen',finance:'Verkoopadministratie',materials:'Materialen en voorraad',bouw_branding:'Aangepaste huisstijl in Bouw toepassen'};
const titles={overview:'Overzicht',companies:'Bedrijven',detail:'Bedrijf beheren',leads:'Leads & verkoop',subscriptions:'Abonnementen',payments:'Betalingen',activity:'Activiteiten',support:'Supportvragen',system:'Systeemstatus',more:'Meer'};
const views=Object.keys(titles);
const empty=msg=>el('div','empty',msg);
let salesLeads=[],billDrafts=[],adminExtraError='',editingLead=null;
let db,sessionUser=null,state={companies:[],payments:[],activity:[],summary:{}},detail=null,page='overview',activeTab='profile',epoch=0,paymentId=null,refreshVersion=0,detailVersion=0;
function notice(msg,kind=''){const n=$('notice');n.textContent=msg||'';n.className='notice '+kind;n.hidden=!msg}
function loginError(msg){text('loginError',msg||'');$('loginError').hidden=!msg}
function statusPill(s){return el('span','pill '+({active:'good',trial:'info',paused:'warn',cancelled:'bad'}[s]||''),statuses[s]||'Nog instellen')}
function boolPill(b,yes,no){return el('span','pill '+(b?'good':'warn'),b?yes:no)}
function syncLabel(msg){text('syncLabel',msg);$('syncLabel').parentElement.firstElementChild.style.background=msg.startsWith('Verbonden')?'#45b580':'#a2afbf'}
function errorText(e){return String(e?.message||e||'Onbekende fout')}
async function api(action,payload={}){
 const {data,error}=await db.functions.invoke('optivio-control',{body:{action,payload}});
 if(error){let e;try{e=await error.context?.json()}catch{};throw Error(e?.error||error.message||'Verbinding mislukt.')}
 if(data?.error)throw Error(data.error);return data;
}
async function busy(b,fn,{auth=false}={}){
 if(!b||b.disabled)return;b.disabled=true;
 const dialog=b.closest('dialog'),err=dialog?.querySelector('.dialog-error');if(err){err.hidden=true;err.textContent=''}
 try{await fn()}catch(e){const msg=errorText(e);if(auth)loginError(msg);else if(err&&dialog.open){err.textContent=msg;err.hidden=false}else notice(msg,'error');}finally{b.disabled=false}
}
function displayPage(p){
 if(!views.includes(p)||p==='detail'&&!detail)return;
 page=p;for(const id of views)$(id).hidden=id!==p;
 text('pageTitle',titles[p]);
 for(const n of document.querySelectorAll('[data-page]')){if(!n.closest('aside,nav'))continue;const on=n.dataset.page===p||p==='detail'&&n.dataset.page==='companies'||['activity','system','leads','support'].includes(p)&&n.dataset.page==='more';n.classList.toggle('active',on);n.setAttribute('aria-current',on?'page':'false')}
 window.scrollTo({top:0,behavior:'auto'});
}
function tab(t){activeTab=t;for(const n of document.querySelectorAll('[data-tab]')){n.classList.toggle('active',n.dataset.tab===t);n.setAttribute('aria-selected',String(n.dataset.tab===t))}for(const id of ['profile','members','brand'])$(id+'Tab').hidden=id!==t}
function setList(id,list){$(id).replaceChildren(...list)}
function metric(label,value,sub,key){const n=el('article','metric');const top=el('div','metric-top',label);if(key){const i=el('span','metric-icon');i.append(icon(key));top.append(i)}n.append(top,el('strong','',value),el('small','',sub));return n}
function companyIdentity(c){const n=el('div','company-cell');n.append(el('div','avatar',(c.name||'O').slice(0,1).toUpperCase()));const d=el('div');d.append(el('b','',c.name));if(c.contact_email)d.append(el('small','',c.contact_email));n.append(d);return n}
function table(headers,rows){if(!rows.length)return empty('Nog geen resultaten.');const wrap=el('div','table-wrap'),t=el('table','table'),thead=el('thead'),hr=el('tr');for(const h of headers){const th=el('th','',h);th.scope='col';hr.append(th)}thead.append(hr);t.append(thead);const body=el('tbody');for(const row of rows){const tr=el('tr');row.forEach((v,i)=>{const td=el('td');if(i>0&&i!==row.length-1)td.dataset.label=headers[i];td.append(v instanceof Node?v:el('span','',v));tr.append(td)});body.append(tr)}t.append(body);wrap.append(t);return wrap}
function companyTable(cs,mode='general'){
 if(!cs.length)return empty('Geen bedrijven gevonden.');
 if(mode==='subscriptions')return table(['Bedrijf','Pakket','Maandprijs','Status','Volgende factuur',''],cs.map(c=>[companyIdentity(c),c.plan,money(c.monthly_cents),statusPill(c.status),fmtDate(c.next_bill_on),button('Beheren',b=>busy(b,()=>openCompany(c.id)))]));
 if(mode==='system')return table(['Bedrijf','Eigenaren','Gmail',''],cs.map(c=>[companyIdentity(c),String(c.owners),boolPill(c.gmail_connected,'Gekoppeld','Niet gekoppeld'),button('Open',b=>busy(b,()=>openCompany(c.id)))]));
 return table(['Bedrijf','Status','Gebruikers','Maandprijs',''],cs.map(c=>[companyIdentity(c),statusPill(c.status),String(c.members),money(c.monthly_cents),button('Open bedrijf',b=>busy(b,()=>openCompany(c.id)))]));
}
function activityRows(rows){
 if(!rows.length)return [empty('Nog geen wijzigingen vanuit Optivio Control.')];
 return rows.map(a=>{const n=el('div','timeline-row'),i=el('div','timeline-dot');i.append(icon('activity'));const d=details(actionLabels[a.action]||'Wijziging',[a.company_name,a.detail].filter(Boolean).join(' · '));const ti=el('time','',fmtDate(a.created_at,true));ti.dateTime=a.created_at;n.append(i,d,ti);return n})
}
function renderOverview(){
 const s=state.summary;const cs=state.companies;
 const pending=cs.filter(c=>!Number(c.owners)||c.status==='unconfigured');
 setList('metrics',[metric('Bedrijven',s.company_count??cs.length,'Totaal aangesloten','companies'),metric('Actieve abonnementen',s.active_count??0,'Administratief actief','subscriptions'),metric('Maandelijkse omzet',money(s.monthly_cents),'Actieve abonnementen, excl. btw','payments'),metric('Ontvangen deze maand',money(s.received_month_cents),'Handmatig geregistreerd','activity')]);
 text('onboardingCount',pending.length);
 setList('onboarding',pending.length?pending.slice(0,6).map(c=>{const n=el('div','compact-row');n.append(details(c.name,!Number(c.owners)?'Nog een eigenaar koppelen':'Abonnement instellen'),button('Instellen',b=>busy(b,()=>openCompany(c.id))));return n}):[empty('Alle bedrijven zijn ingericht.')]);
 const active=cs.filter(c=>c.status==='active').sort((a,b)=>Number(b.monthly_cents)-Number(a.monthly_cents)).slice(0,6);
 setList('revenueChart',active.length?active.map(c=>{const n=el('div','chart-row'),h=el('div','chart-head'),track=el('div','track'),bar=el('i');h.append(el('span','',c.name),el('b','',money(c.monthly_cents)));bar.style.width=(Number(s.monthly_cents)>0?Math.max(0,Math.min(100,100*Number(c.monthly_cents)/Number(s.monthly_cents))):0)+'%';track.append(bar);n.append(h,track);return n}):[empty('Nog geen actieve abonnementen. Stel een maandprijs en actieve status in bij een bedrijf.')]);
 $('recentCompanies').replaceChildren(companyTable([...cs].sort((a,b)=>String(b.created_at).localeCompare(String(a.created_at))).slice(0,5)));
 setList('recentActivity',activityRows(state.activity.slice(0,5)));
}
function renderCompanies(){const q=val('companySearch').trim().toLowerCase(),f=val('companyFilter');$('companyList').replaceChildren(companyTable(state.companies.filter(c=>(f==='all'||c.status===f)&&[c.name,c.contact_email].join(' ').toLowerCase().includes(q))))}
function renderSubscriptions(){const s=state.summary,cs=state.companies;setList('subscriptionMetrics',[metric('Actief',s.active_count??0,'Abonnementen','subscriptions'),metric('Maandelijkse omzet',money(s.monthly_cents),'Actief, excl. btw','payments'),metric('Nog instellen',cs.filter(c=>c.status==='unconfigured').length,'Geen actieve omzet','clock')]);$('subList').replaceChildren(companyTable(cs,'subscriptions'))}
function renderPayments(){const s=state.summary;
 setList('paymentMetrics',[metric('Totaal ontvangen',money(s.received_cents),'Geregistreerde ontvangsten','payments'),metric('Deze maand',money(s.received_month_cents),'Geregistreerd','activity')]);
 setList('paymentList',state.payments.length?state.payments.map(p=>{const n=el('div','compact-row'),r=el('div','row-actions');r.append(el('b','',money(p.amount_cents)),boolPill(p.status==='received','Ontvangen','Gecorrigeerd'));if(p.status==='received')r.append(button('Corrigeren',b=>{if(!confirm('Deze ontvangstregistratie corrigeren? Dit is geen terugbetaling via de bank.'))return;return busy(b,async()=>{await api('void_payment',{company_id:p.company_id,payment_id:p.id});await refresh();notice('Ontvangstregistratie gecorrigeerd.','ok')})},'danger small'));n.append(details(p.company_name,[fmtDate(p.paid_on),p.reference].filter(Boolean).join(' · ')),r);return n}):[empty('Nog geen ontvangsten geregistreerd.')]);
}
function renderSystem(){const cs=state.companies;setList('systemMetrics',[metric('Database', 'Verbonden','Laatste geslaagde aanvraag','system'),metric('Gmail gekoppeld',cs.filter(c=>c.gmail_connected).length,'Tokenstatus niet live getest','mail'),metric('Zonder eigenaar',cs.filter(c=>!Number(c.owners)).length,'Onboarding nodig','users')]);$('systemList').replaceChildren(companyTable(cs,'system'))}
function render(){renderGoal();renderPlatformSupport();renderLeadList();renderBillQueue();renderOverview();renderCompanies();renderSubscriptions();renderPayments();renderSystem();setList('allActivity',activityRows(state.activity))}
async function refresh(){const e=epoch,r=++refreshVersion;syncLabel('Verbinden…');try{const data=await api('dashboard');if(e!==epoch||r!==refreshVersion)return false;state={companies:data.companies||[],payments:data.payments||[],activity:data.activity||[],summary:data.summary||{}};render();await Promise.all([loadExtras(),loadPlatformSupport()]);if(e!==epoch||r!==refreshVersion)return false;syncLabel('Verbonden · '+new Date().toLocaleTimeString('nl-NL',{hour:'2-digit',minute:'2-digit'}));return true}catch(err){if(e!==epoch||r!==refreshVersion)return false;syncLabel('Niet bijgewerkt');throw err}}
function colColor(v,d){return /^#[0-9a-f]{6}$/i.test(v||'')?v:d}
function preview(){
 const n=$('brandPreview');n.style.background=val('primaryColor');text('previewName',val('profileName')||detail?.company?.name||'Bedrijf');const logo=$('previewLogo');logo.replaceChildren(el('span','',(detail?.company?.name||'O').slice(0,1)));
 logo.style.background=val('accentColor');
 try{const u=new URL(val('brandLogo'));if(u.protocol==='https:'){const img=el('img');img.alt='Bedrijfslogo';img.referrerPolicy='no-referrer';img.onload=()=>{try{if(new URL(val('brandLogo')).href===img.src)logo.replaceChildren(img)}catch{}};img.src=u.href}}catch{}
}
function renderDetail(){
 const d=detail,c=d.company,a=d.account||{},s=d.settings||{};
 text('detailName',c.name);text('detailId','Bedrijf aangemaakt '+fmtDate(c.created_at));const badge=statusPill(a.status);$('detailStatus').className=badge.className;text('detailStatus',badge.textContent);
 setList('detailHealth',[metric('Gebruikers',d.members?.length??0,'Bedrijfstoegang','users'),metric('Projecten',d.health?.projects??0,'Bestaande bedrijfsgegevens','companies'),metric('Documentcontrole',d.health?.review??0,'Te beoordelen documenten','activity'),metric('Gmail',d.health?.gmail_connected?'Gekoppeld':'Niet gekoppeld','Koppelen in Bouw','mail')]);
 for(const [k,v] of Object.entries({profileName:c.name,profileEmail:a.contact_email,profilePhone:a.phone,profileWebsite:a.website,profilePlan:a.plan||'Optivio Bouw',profileStatus:a.status||'unconfigured',profileMonthly:(Number(a.monthly_cents)||0)/100,profileSetup:(Number(a.setup_cents)||0)/100,profileStart:a.starts_on,profileNext:a.next_bill_on,profileNotes:a.notes,brandLogo:s.logo_url,brandWelcome:s.welcome_message,primaryColor:colColor(s.primary_color,'#172554'),accentColor:colColor(s.accent_color,'#3b82f6')}))set(k,v);
 setList('featureList',Object.entries(featureLabels).map(([k,l])=>{const label=el('label','feature-toggle',l),cb=el('input');cb.type='checkbox';cb.dataset.feature=k;cb.checked=k==='bouw_branding'?s.feature_flags?.[k]===true:s.feature_flags?.[k]!==false;label.append(cb);return label}));
 const owner=d.members?.find(m=>m.role==='owner'&&m.verified);
 const checklist=[['Bedrijf aangemaakt',true,null],['Eigenaar gekoppeld en geverifieerd',!!owner,'members'],['Pakket en maandprijs afgesproken',a.status==='active'&&Number(a.monthly_cents)>0,'profile'],['Volgende factuurdatum ingesteld',!!a.next_bill_on,'profile'],['Gmail gekoppeld (optioneel)',!!d.health?.gmail_connected,null]];
 setList('onboardChecklist',checklist.map(([label,done,target])=>{const n=el('div','compact-row');n.append(details(label,done?'Gereed':'Nog regelen'),boolPill(done,'Gereed','Open'));if(target&&!done)n.append(button('Instellen',()=>tab(target),'secondary small'));return n}));
 preview();renderMembers();tab(activeTab);
}
function renderMembers(){
 const members=detail.members||[];
 setList('memberList',members.length?members.map(m=>{
  const n=el('div','compact-row member-row'),r=el('div','row-actions'),sel=el('select');sel.setAttribute('aria-label','Rol van '+m.email);for(const [k,l] of Object.entries(roleLabels)){const o=el('option','',l);o.value=k;sel.append(o)}sel.value=m.role;
  const cid=detail.company.id;
  const save=button('Rol opslaan',b=>{if(sel.value===m.role)return;if(!confirm('Rol van '+m.email+' wijzigen naar '+roleLabels[sel.value]+'?'))return;return busy(b,async()=>{await api('member_role',{company_id:cid,user_id:m.user_id,role:sel.value});await reloadCompany(cid);notice('Gebruikersrol bijgewerkt.','ok')})},'secondary small');
  const remove=button('Intrekken',b=>{if(!confirm('Bedrijfstoegang van '+m.email+' intrekken? Het account zelf blijft bestaan.'))return;return busy(b,async()=>{await api('member_remove',{company_id:cid,user_id:m.user_id});await reloadCompany(cid);notice('Bedrijfstoegang ingetrokken.','ok')})},'danger small');
  r.append(sel,save,remove);n.append(details(m.email||'Account',roleLabels[m.role]+' · '+(m.verified?'Bevestigd':m.invited?'Uitnodiging open':'Nog onbevestigd')),r);return n
 }):[empty('Nog geen eigenaar of gebruiker gekoppeld. Voeg een eigenaar toe.')]);
}
async function openCompany(cid,keepTab=false){const e=epoch,r=++detailVersion;const data=await api('company_detail',{company_id:cid});if(e!==epoch||r!==detailVersion)return false;detail=data;fieldWorkers=[];renderFieldWorkers();if(!keepTab)activeTab='profile';renderDetail();displayPage('detail');await loadFieldWorkers(cid);return true}
async function reloadCompany(cid){await refresh();if(page==='detail'&&detail?.company.id===cid)await openCompany(cid,true)}
function showDialog(id){const d=$(id);d.querySelectorAll('.dialog-error').forEach(n=>{n.hidden=true;n.textContent=''});d.showModal()}
function hideDialog(id){$(id).close()}
function resetPrivate(){platformSupport=[];fieldWorkers=[];editingTicket=null;for(const id of ['platformSupportList','supportMetrics','fieldWorkerList','goalSummary','followUpAgenda'])$(id).replaceChildren();$('fieldForm').reset();$('supportReplyForm').reset();salesLeads=[];billDrafts=[];adminExtraError='';editingLead=null;for(const id of ['leadList','leadMetrics','billList','dueBills'])$(id).replaceChildren();$('leadForm').reset();epoch++;refreshVersion++;detailVersion++;sessionUser=null;detail=null;state={companies:[],payments:[],activity:[],summary:{}};for(const d of document.querySelectorAll('dialog[open]'))d.close();for(const id of ['metrics','onboarding','revenueChart','recentCompanies','recentActivity','companyList','detailHealth','onboardChecklist','memberList','featureList','subList','subscriptionMetrics','paymentMetrics','paymentList','allActivity','systemMetrics','systemList'])$(id).replaceChildren();for(const id of ['profileForm','brandForm','memberForm','paymentForm','newCompanyForm'])$(id).reset();for(const id of ['detailName','detailId','detailStatus','accountEmail','previewName','memberCompany'])text(id,'');$('previewLogo').replaceChildren();$('paymentCompany').replaceChildren();set('companySearch','');set('companyFilter','all');$('workspace').hidden=true;$('loginScreen').hidden=false;set('password','');notice('')}
async function startSession(){
 const e=epoch;const {data,error}=await db.auth.getSession();if(error)throw error;
 if(e!==epoch)return;
 if(!data.session){resetPrivate();return}
 try{
  sessionUser=data.session.user;
  await refresh();
  if(e!==epoch)return;
  text('accountEmail',sessionUser.email);loginError('');$('loginScreen').hidden=true;$('workspace').hidden=false;displayPage('overview');
 }catch(e){resetPrivate();await db.auth.signOut({scope:'local'});loginError(errorText(e))}
}
async function logout(){resetPrivate();const {error}=await db.auth.signOut({scope:'local'});if(error)loginError('Uitloggen mislukt: '+error.message);else loginError('')}

const leadPhases={new:'Nieuw',contacted:'Benaderd',replied:'Reactie',demo:'Demo gepland',proposal:'Voorstel',won:'Klant',lost:'Afgevallen'};
async function extraQuery(q){const {data,error}=await q;if(error)throw error;return data||[]}
async function loadExtras(){
 const e=epoch;try{const [l,b]=await Promise.all([extraQuery(db.from('optivio_sales_leads').select('*').order('created_at',{ascending:false}).limit(1000)),extraQuery(db.from('optivio_bill_drafts').select('*').order('bill_on',{ascending:false}).limit(500))]);if(e!==epoch)return;salesLeads=l;billDrafts=b;adminExtraError=''}catch(err){if(e!==epoch)return;salesLeads=[];billDrafts=[];adminExtraError=errorText(err)}
 renderLeadList();renderBillQueue();renderGoal();
}
function renderLeadList(){
 const active=salesLeads.filter(l=>!['won','lost'].includes(l.status));
 const overdue=active.filter(l=>l.follow_up&&l.follow_up<=day());
 setList('leadMetrics',[metric('Open leads',active.length,'In je verkoopproces','users'),metric('Opvolgen',overdue.length,'Vandaag of eerder','clock'),metric('Klant geworden',salesLeads.filter(l=>l.status==='won').length,'Gewonnen leads','companies')]);
 if(adminExtraError){$('leadList').replaceChildren(empty('Leads laden mislukt: '+adminExtraError));return}
 const q=val('leadSearch').toLowerCase().trim(),f=val('leadFilter');
 const filtered=salesLeads.filter(l=>(f==='all'||l.status===f)&&[l.company_name,l.contact_name,l.email,l.phone,l.notes].join(' ').toLowerCase().includes(q)).sort((a,b)=>(a.follow_up||'9999').localeCompare(b.follow_up||'9999'));
 $('leadList').replaceChildren(table(['Bedrijf','Fase','Volgende actie','Actie'],filtered.map(l=>[details(l.company_name,[l.contact_name,l.phone,l.email].filter(Boolean).join(' · ')),el('span','pill '+(l.status==='won'?'good':l.status==='lost'?'bad':'info'),leadPhases[l.status]),details(fmtDate(l.follow_up),l.follow_up&&l.follow_up<=day()&&!['won','lost'].includes(l.status)?'Opvolgen':' '),button('Open',()=>openLead(l))])));
}
function openLead(l=null){editingLead=l;$('leadForm').reset();text('leadDialogTitle',l?'Lead bewerken':'Nieuwe lead');set('leadCompany',l?.company_name||'');set('leadContact',l?.contact_name||'');set('leadEmail',l?.email||'');set('leadPhone',l?.phone||'');set('leadStatus',l?.status||'new');set('leadDate',l?.follow_up||'');set('leadNotes',l?.notes||'');$('deleteLead').hidden=!l;showDialog('leadDialog')}
function dueCompanies(){return state.companies.filter(c=>c.status==='active'&&c.next_bill_on&&Number(c.monthly_cents)>0).sort((a,b)=>a.next_bill_on.localeCompare(b.next_bill_on))}
function renderBillQueue(){
 if(adminExtraError){$('dueBills').replaceChildren(empty('Factuurplanning laden mislukt: '+adminExtraError));$('billList').replaceChildren();$('prepareBills').disabled=true;return}
 const cs=dueCompanies();const missing=cs.filter(c=>c.next_bill_on<=day()&&!billDrafts.some(b=>b.company_id===c.id&&b.bill_on===c.next_bill_on));$('prepareBills').disabled=!missing.length;
 $('dueBills').replaceChildren(table(['Bedrijf','Factuurdatum','Bedrag excl. btw','Status'],cs.map(c=>[c.name,fmtDate(c.next_bill_on),money(c.monthly_cents),el('span','pill '+(c.next_bill_on<=day()?'warn':'info'),billDrafts.some(b=>b.company_id===c.id&&b.bill_on===c.next_bill_on)?'Concept aanwezig':c.next_bill_on<=day()?'Te maken':'Gepland')])));
 $('billList').replaceChildren(table(['Bedrijf','Datum','Bedrag excl. btw','Status / actie'],billDrafts.map(b=>{const n=el('div','row-actions');n.append(el('span','pill '+(b.state==='handled'?'good':'warn'),{draft:'Concept',handled:'Afgehandeld',void:'Vervallen'}[b.state]));if(b.state==='draft'){
 n.append(button('Afhandelen',btn=>busy(btn,async()=>{if(!confirm('Dit concept afhandelen en de volgende factuurdatum één maand doorschuiven (als die nog overeenkomt)? Dit verstuurt geen factuur en registreert geen betaling.'))return;await extraQuery(db.from('optivio_bill_drafts').update({state:'handled'}).eq('id',b.id).eq('state','draft').select('id').single());await refresh();notice('Concept afgehandeld. De factuurdatum schuift door als die nog overeenkwam.','ok')}),'secondary small'));
 n.append(button('Vervallen',btn=>busy(btn,async()=>{if(!confirm('Dit concept laten vervallen?'))return;await extraQuery(db.from('optivio_bill_drafts').update({state:'void'}).eq('id',b.id).eq('state','draft').select('id').single());await loadExtras()}),'secondary small'))}
 return [state.companies.find(c=>c.id===b.company_id)?.name||'Bedrijf',fmtDate(b.bill_on),money(b.amount_cents),n]})));
}
async function prepareBills(){
 const pending=dueCompanies().filter(c=>c.next_bill_on<=day()&&!billDrafts.some(b=>b.company_id===c.id&&b.bill_on===c.next_bill_on));
 if(!pending.length)return;if(!confirm(pending.length+' factuurconcept(en) aanmaken? Er worden geen facturen verstuurd en geen bedragen afgeschreven.'))return;
 // unique company + bill date prevents duplicate concepts across tabs.
 const {error}=await db.from('optivio_bill_drafts').upsert(pending.map(c=>({company_id:c.id,bill_on:c.next_bill_on,amount_cents:c.monthly_cents})),{onConflict:'company_id,bill_on',ignoreDuplicates:true});if(error)throw error;await loadExtras();notice('Factuurconcepten voorbereid. Controleer ze voordat je factureert.','ok')
}

let platformSupport=[],fieldWorkers=[],editingTicket=null;
function renderGoal(){
 const goal=Math.max(1,Number(val('goalCount'))||15),price=Math.max(0,Number(val('goalPrice'))||0);
 const active=state.companies.filter(c=>c.status==='active').length;
 text('goalSummary',active+' van '+goal+' actieve klanten · Doelomzet '+money(Math.round(goal*price*100))+' per maand excl. btw');
 const due=salesLeads.filter(l=>l.follow_up&&!['lost','won'].includes(l.status)).sort((a,b)=>a.follow_up.localeCompare(b.follow_up));
 $('followUpAgenda').replaceChildren(table(['Datum','Bedrijf','Actie'],due.map(l=>[fmtDate(l.follow_up),details(l.company_name,leadPhases[l.status]),button('Open',()=>openLead(l))])));
}
async function loadPlatformSupport(){
 const e=epoch;try{const data=await extraQuery(db.from('optivio_support').select('*').order('created_at',{ascending:false}).limit(300));if(e!==epoch)return;platformSupport=data;renderPlatformSupport()}catch(err){if(e!==epoch)return;platformSupport=[];$('platformSupportList').replaceChildren(empty('Support laden mislukt: '+errorText(err)))}
}
function renderPlatformSupport(){
 setList('supportMetrics',[metric('Open',platformSupport.filter(t=>t.state==='open').length,'Nieuwe vragen','mail'),metric('In behandeling',platformSupport.filter(t=>t.state==='in_progress').length,'Actieve tickets','clock'),metric('Opgelost',platformSupport.filter(t=>t.state==='resolved').length,'Afgeronde vragen','system')]);
 $('platformSupportList').replaceChildren(table(['Bedrijf / onderwerp','Datum','Status','Actie'],platformSupport.map(t=>[details(state.companies.find(c=>c.id===t.company_id)?.name||'Bedrijf',t.subject),fmtDate(t.created_at),el('span','pill '+(t.state==='resolved'?'good':'warn'),{open:'Open',in_progress:'In behandeling',resolved:'Opgelost'}[t.state]),button('Beantwoorden',()=>openTicket(t))])));
}
function openTicket(t){editingTicket=t;text('supportTicketTitle',t.subject);text('supportTicketDescription',t.description);set('ticketState',t.state);set('ticketAnswer',t.answer);showDialog('supportDialog')}
async function saveTicket(){if(!editingTicket)return;await extraQuery(db.from('optivio_support').update({state:val('ticketState'),answer:val('ticketAnswer'),updated_at:new Date().toISOString()}).eq('id',editingTicket.id).select('id').single());hideDialog('supportDialog');await loadPlatformSupport();notice('Supportantwoord opgeslagen in de bedrijfsapp.','ok')}
async function loadFieldWorkers(cid){const e=epoch,r=detailVersion;try{const data=await extraQuery(db.from('optivio_field_workers').select('company_id,user_id,display_name,email,enabled').eq('company_id',cid).order('display_name').limit(300));if(e!==epoch||r!==detailVersion||detail?.company.id!==cid)return;fieldWorkers=data;renderFieldWorkers()}catch(err){if(e!==epoch||r!==detailVersion)return;$('fieldWorkerList').replaceChildren(empty('Medewerkers laden mislukt: '+errorText(err)))}}
function renderFieldWorkers(){setList('fieldWorkerList',fieldWorkers.length?fieldWorkers.map(w=>{const n=el('div','compact-row');n.append(details(w.display_name,w.email),boolPill(w.enabled,'Actief','Ingetrokken'),button(w.enabled?'Toegang intrekken':'Heractiveren',b=>busy(b,async()=>{if(!confirm((w.enabled?'Trek de beperkte teamtoegang in voor ':'Activeer de beperkte teamtoegang voor ')+w.display_name+'?'))return;await extraQuery(db.from('optivio_field_workers').update({enabled:!w.enabled}).eq('company_id',w.company_id).eq('user_id',w.user_id).select('user_id').single());await loadFieldWorkers(w.company_id);notice('Teamtoegang gewijzigd.','ok')}),'secondary small'));return n}):[empty('Nog geen teammedewerkers. Nodig een medewerker uit via het e-mailadres.')]);}
async function inviteFieldWorker(){
 if(!detail)return;const cid=detail.company.id,name=val('fieldName').trim(),email=val('fieldEmail').trim();
 if(!confirm('Geef '+email+' beperkte teamtoegang tot '+detail.company.name+'? Voor een nieuw account wordt één uitnodiging aangevraagd.'))return;
 const {data,error}=await db.functions.invoke('optivio-field-invite',{body:{company_id:cid,name,email}});if(error){let d;try{d=await error.context?.json()}catch{}throw Error(d?.error||error.message)}if(data?.error)throw Error(data.error);
 hideDialog('fieldDialog');await loadFieldWorkers(cid);notice(data.invitation_sent?'Teamtoegang gekoppeld en uitnodigingsmail aangevraagd. Laat de medewerker de link bevestigen.':'Bestaand account gekoppeld aan Optivio Team.','ok')
}

function dateHeading(){const now=new Date(),hour=Number(new Intl.DateTimeFormat('nl-NL',{timeZone:'Europe/Amsterdam',hour:'numeric',hourCycle:'h23'}).format(now)),g=hour<12?'Goedemorgen':hour<18?'Goedemiddag':'Goedenavond';$('overview').querySelector('h1').textContent=g+', Optivio.';text('todayText',new Intl.DateTimeFormat('nl-NL',{timeZone:'Europe/Amsterdam',weekday:'long',day:'numeric',month:'long'}).format(now)+' · Jouw bedrijven en abonnementen.')}
function setupInstall(){
 let prompt;window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();prompt=e;$('install').hidden=false});$('install').onclick=async()=>{if(prompt){await prompt.prompt();await prompt.userChoice;prompt=null;$('install').hidden=true}};
 window.addEventListener('appinstalled',()=>$('install').hidden=true);
 $('updateApp').onclick=()=>location.replace('./index.html?update='+Date.now());
 if('serviceWorker'in navigator){let old=navigator.serviceWorker.controller;navigator.serviceWorker.addEventListener('controllerchange',()=>{if(old)$('updateNotice').hidden=false;old=navigator.serviceWorker.controller});const registration=navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'});const check=()=>registration.then(r=>r.update()).catch(()=>{});check();document.addEventListener('visibilitychange',()=>{if(!document.hidden)check()})}
}
try{
 if(!window.supabase||!window.OPTIVIO_CONFIG)throw Error('De verbinding met Supabase kon niet worden geladen.');
 db=window.supabase.createClient(window.OPTIVIO_CONFIG.url,window.OPTIVIO_CONFIG.key,{auth:{storageKey:'optivio-control-auth-v1',detectSessionInUrl:false}});
 dateHeading();setupInstall();$('goalCount').oninput=renderGoal;$('goalPrice').oninput=renderGoal;$('supportRefresh').onclick=()=>busy($('supportRefresh'),loadPlatformSupport);$('supportReplyForm').onsubmit=e=>{e.preventDefault();busy($('ticketSave'),saveTicket)};$('inviteField').onclick=()=>{if(!detail)return;$('fieldForm').reset();text('fieldCompanyName',detail.company.name);showDialog('fieldDialog')};$('fieldForm').onsubmit=e=>{e.preventDefault();busy($('fieldSubmit'),inviteFieldWorker)};$('newLead').onclick=()=>openLead();$('leadSearch').oninput=renderLeadList;$('leadFilter').onchange=renderLeadList;$('refreshLeads').onclick=()=>busy($('refreshLeads'),loadExtras);$('prepareBills').onclick=async()=>{await busy($('prepareBills'),prepareBills);renderBillQueue()};$('leadForm').onsubmit=e=>{e.preventDefault();busy($('saveLead'),async()=>{const p={company_name:val('leadCompany').trim(),contact_name:val('leadContact').trim(),email:val('leadEmail').trim(),phone:val('leadPhone').trim(),status:val('leadStatus'),follow_up:val('leadDate')||null,notes:val('leadNotes')};await extraQuery(editingLead?db.from('optivio_sales_leads').update(p).eq('id',editingLead.id).select('id').single():db.from('optivio_sales_leads').insert(p).select('id').single());hideDialog('leadDialog');await loadExtras();notice('Lead opgeslagen.','ok')})};$('deleteLead').onclick=()=>busy($('deleteLead'),async()=>{if(!editingLead||!confirm('Deze lead definitief verwijderen?'))return;await extraQuery(db.from('optivio_sales_leads').delete().eq('id',editingLead.id).select('id').single());hideDialog('leadDialog');await loadExtras();notice('Lead verwijderd.','ok')});
 for(const n of document.querySelectorAll('[data-page]'))n.onclick=()=>{detailVersion++;displayPage(n.dataset.page);notice('')};
 for(const n of document.querySelectorAll('[data-tab]'))n.onclick=()=>tab(n.dataset.tab);
 for(const n of document.querySelectorAll('[data-close]'))n.onclick=()=>hideDialog(n.dataset.close);
 for(const n of document.querySelectorAll('[data-new-company]'))n.onclick=()=>{$('newCompanyForm').reset();showDialog('newCompanyDialog')};
 for(const id of ['logout','mobileLogout','moreLogout'])$(id).onclick=()=>busy($(id),logout);
 for(const id of ['refresh','systemRefresh'])$(id).onclick=()=>busy($(id),async()=>{await refresh();notice('Overzicht bijgewerkt.','ok')});
 $('companySearch').oninput=renderCompanies;$('companyFilter').onchange=renderCompanies;
 $('loginForm').onsubmit=e=>{e.preventDefault();busy($('loginButton'),async()=>{loginError('');const {error}=await db.auth.signInWithPassword({email:val('email').trim(),password:val('password')});if(error)throw error;set('password','');await startSession()},{auth:true})};
 $('newCompanyForm').onsubmit=e=>{e.preventDefault();busy($('createCompany'),async()=>{const name=val('newName').trim(),email=val('newEmail').trim(),invite=$('fastOwner').checked;if(invite&&!email)throw Error('Vul het e-mailadres van de eigenaar in.');if(invite&&!confirm('Bedrijf '+name+' aanmaken en eigenaarstoegang uitnodigen voor '+email+'?'))return;const r=await api('create_company',{name,contact_email:email,monthly_cents:cents(val('newMonthly'))});hideDialog('newCompanyDialog');let msg='Bedrijf aangemaakt. Koppel de eigenaar bij Gebruikers.';if(invite){try{const inv=await api('invite_member',{company_id:r.company_id,email,role:'owner'});msg=inv.invitation_sent?'Bedrijf aangemaakt en uitnodigingsmail aangevraagd.':'Bedrijf aangemaakt en bestaand account gekoppeld.'}catch(e){msg='Bedrijf aangemaakt; uitnodiging niet afgerond: '+errorText(e)}}await refresh();await openCompany(r.company_id);notice(msg,'ok')})};
 $('profileForm').onsubmit=e=>{e.preventDefault();if(!detail)return;busy($('saveProfile'),async()=>{const cid=detail.company.id;await api('save_company',{company_id:cid,name:val('profileName').trim(),contact_email:val('profileEmail').trim(),phone:val('profilePhone').trim(),website:val('profileWebsite').trim(),plan:val('profilePlan').trim(),status:val('profileStatus'),monthly_cents:cents(val('profileMonthly')),setup_cents:cents(val('profileSetup')),starts_on:val('profileStart'),next_bill_on:val('profileNext'),notes:val('profileNotes')});await reloadCompany(cid);notice('Bedrijfsgegevens en abonnement opgeslagen.','ok')})};
 $('addMember').onclick=()=>{if(!detail)return;$('memberForm').reset();set('memberEmail',detail.account?.contact_email||'');set('memberRole',detail.members?.some(m=>m.role==='owner')?'admin':'owner');text('memberCompany',detail.company.name);showDialog('memberDialog')};
 $('memberForm').onsubmit=e=>{e.preventDefault();if(!detail)return;const email=val('memberEmail').trim(),role=val('memberRole'),cid=detail.company.id;if(!confirm('Geef '+email+' toegang als '+roleLabels[role]+' bij '+detail.company.name+'? Voor een nieuw account wordt een uitnodigingsmail verstuurd.'))return;busy($('inviteSubmit'),async()=>{const r=await api('invite_member',{company_id:cid,email,role});hideDialog('memberDialog');await reloadCompany(cid);notice(r.invitation_sent?'Uitnodigingsmail aangevraagd en bedrijfstoegang gekoppeld. Controleer bij de klant of de mail aankomt.':r.already_invited?'Bestaande uitnodiging gekoppeld. De gebruiker moet de eerdere mail nog bevestigen.':'Bestaand account gekoppeld.','ok')})};
 for(const id of ['brandLogo','primaryColor','accentColor'])$(id).oninput=preview;
 $('brandForm').onsubmit=e=>{e.preventDefault();if(!detail)return;busy($('saveBrand'),async()=>{const cid=detail.company.id,flags={};for(const n of document.querySelectorAll('[data-feature]'))flags[n.dataset.feature]=n.checked;await api('save_settings',{company_id:cid,logo_url:val('brandLogo').trim(),welcome_message:val('brandWelcome'),primary_color:val('primaryColor'),accent_color:val('accentColor'),feature_flags:flags});await reloadCompany(cid);notice('Huisstijl en schermfuncties opgeslagen.','ok')})};
 $('addPayment').onclick=()=>{if(!state.companies.length){notice('Voeg eerst een bedrijf toe.','error');return}$('paymentForm').reset();paymentId=crypto.randomUUID();$('paymentCompany').replaceChildren(...state.companies.map(c=>{const o=el('option','',c.name);o.value=c.id;return o}));$('paymentDate').max=day();set('paymentDate',day());showDialog('paymentDialog')};
 $('paymentForm').onsubmit=e=>{e.preventDefault();if(!confirm('Deze ontvangen betaling van '+money(cents(val('paymentAmount')))+' registreren? Er wordt geen geld afgeschreven.'))return;busy($('recordPayment'),async()=>{await api('record_payment',{company_id:val('paymentCompany'),payment_id:paymentId,amount_cents:cents(val('paymentAmount')),paid_on:val('paymentDate'),reference:val('paymentReference').trim()});hideDialog('paymentDialog');await refresh();notice('Ontvangst geregistreerd.','ok')})};
 db.auth.onAuthStateChange(event=>{if(event==='SIGNED_OUT')resetPrivate()});
 startSession().catch(e=>loginError(errorText(e)));
}catch(e){loginError(errorText(e))}
})();
