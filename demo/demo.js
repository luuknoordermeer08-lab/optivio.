'use strict';
const $=id=>document.getElementById(id);
const labels={auto:'Automatisch',home:'Overzicht',projects:'Projecten & klussen',planning:'Planning',inbox:'Mail & documenten',work:'Uren & werkbonnen',sales:'Offertes & facturen',stock:'Materialen & voorraad'};
const mk=(tag,cls,txt)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(txt!==undefined)n.textContent=txt;return n};
const money=x=>new Intl.NumberFormat('nl-NL',{style:'currency',currency:'EUR'}).format(x);
const date=x=>x?new Date(x+'T12:00:00').toLocaleDateString('nl-NL',{day:'numeric',month:'short'}):'Niet gepland';
const today=()=>new Date().toISOString().slice(0,10);
const shift=n=>{const d=new Date();d.setDate(d.getDate()+n);return d.toISOString().slice(0,10)};
const uid=()=>Math.random().toString(36).slice(2);
const seed=()=>({projects:[{id:'p1',name:'Badkamerrenovatie',client:'Familie Voorbeeld',location:'Naaldwijk',state:'Ingepland',date:shift(1)},{id:'p2',name:'Meterkast vervangen',client:'Demo Wonen',location:'Wateringen',state:'Aanvraag',date:shift(2)},{id:'p3',name:'Dakisolatie',client:'Fictieve VvE',location:'Monster',state:'In uitvoering',date:shift(3)}],inbox:[{id:'i1',name:'Factuur bouwmaterialen',vendor:'Voorbeeld Groothandel',amount:1248,type:'Inkoopfactuur',state:'Te controleren'},{id:'i2',name:'Offerte elektra',vendor:'Demo Elektrotechniek',amount:860,type:'Ontvangen offerte',state:'Te controleren'}],work:[{id:'w1',project:'p1',employee:'Sam Demo',date:today(),name:'Voorbereiding en sloopwerk',kind:'Uren',hours:6,state:'Geregistreerd'},{id:'w2',project:'p3',employee:'Alex Voorbeeld',date:today(),name:'Isolatie en afwerking',kind:'Werkbon',hours:0,state:'Open'}],sales:[{id:'s1',name:'Offerte badkamer',client:'Familie Voorbeeld',type:'Offerte',amount:5450,state:'Concept'},{id:'s2',name:'Factuur renovatie',client:'Demo Wonen',type:'Factuur',amount:1895,state:'Verzonden (demo)'}],stock:[{id:'m1',name:'PVC buis 40 mm',amount:18,min:5},{id:'m2',name:'Installatiedraad',amount:2,min:10},{id:'m3',name:'Kit wit',amount:12,min:4}],mailImported:false});
let state=seed(),page='home',edit=null,formKind='',demoPrep=null;
const notice=t=>{$('toast').textContent=t;$('toast').hidden=false};
const button=(txt,fn,cls='')=>{const b=mk('button',cls,txt);b.type='button';b.onclick=fn;return b};
const pill=(txt,cls='')=>mk('span','pill '+cls,txt);
const panel=(title,extra)=>{const p=mk('section','panel'),h=mk('div','panel-head');h.append(mk('h2','',title));if(extra)h.append(extra);p.append(h);return p};
function item(title,sub,...controls){const n=mk('div','item'),left=mk('div'),right=mk('div','actions');left.append(mk('b','',title),mk('p','',sub));right.append(...controls);n.append(left,right);return n}
function list(p,arr,render){if(!arr.length)p.append(mk('p','empty','Geen resultaten.'));else arr.forEach(x=>p.append(render(x)));return p}
const projectName=id=>state.projects.find(p=>p.id===id)?.name||'Project';
function projectRow(p){return item(p.name,[p.client,p.location,date(p.date)].filter(Boolean).join(' · '),pill(p.state,p.state==='Afgerond'?'good':p.state==='Aanvraag'?'warn':'strong'),button('Open',()=>openForm('projects',p)))}
function inboxRow(r){return item(r.name,r.vendor+' · '+r.type,pill(r.state,r.state==='Verwerkt'?'good':'warn'),mk('b','money',money(r.amount)),button(r.state==='Verwerkt'?'Bekijken':'Controleren',()=>openForm('inbox',r)))}
function workRow(w){return item(projectName(w.project),[w.employee,date(w.date),w.name].join(' · '),pill(w.kind==='Uren'?w.hours+' uur':w.state,w.state==='Afgerond'?'good':'strong'),button('Open',()=>openForm('work',w)))}
function salesRow(s){return item(s.name,s.client+' · '+s.type,mk('b','money',money(s.amount)),pill(s.state,s.state==='Concept'?'warn':'good'),button('Open',()=>openForm('sales',s)))}
function stockRow(s){return item(s.name,'Minimum: '+s.min,pill(s.amount+' stuks',s.amount<=s.min?'warn':'good'),button('Wijzigen',()=>openForm('stock',s)))}
function go(p){page=p;$('pageTitle').textContent=labels[p];document.querySelectorAll('[data-page]').forEach(n=>{n.classList.toggle('active',n.dataset.page===p);n.setAttribute('aria-current',n.dataset.page===p?'page':'false')});$('toast').hidden=true;render()}
function stat(title,value,sub,p){const b=button('',()=>go(p),'stat');b.append(mk('small','',title),mk('b','',value),mk('small','',sub));return b}
function render(){
 const c=$('content');c.replaceChildren();const prim=$('primary');prim.hidden=false;
 const map={auto:['Vernieuwen','auto'],home:['+ Nieuw project','projects'],projects:['+ Nieuw project','projects'],planning:['+ Inplannen','projects'],inbox:['Simuleer mailimport','inbox'],work:['+ Registreren','work'],sales:['+ Document','sales'],stock:['+ Materiaal','stock']};
 prim.textContent=map[page][0];prim.onclick=()=>page==='auto'?render():page==='inbox'?importMail():openForm(map[page][1]);
 if(page==='auto'){renderAutoDemo(c);return}
 if(page==='home'){
  const hero=mk('section','hero'),h=mk('div');h.append(mk('h2','','Alles voor jouw werkdag.'),mk('p','','Probeer de echte workflow met een fictief bouwbedrijf.'));hero.append(h);const demo=mk('a','','Plan een kennismaking ↗');demo.href='../#contact';hero.append(demo);c.append(hero);
  const ready=panel('Automatische acties',button('Bekijk acties',()=>go('auto'),'primary'));ready.append(mk('p','muted','Optivio bereidt voorstellen en controles voor op basis van je werkdag.'));c.append(ready);
  const g=mk('div','grid');g.append(stat('Open projecten',state.projects.filter(p=>p.state!=='Afgerond').length,'Klusoverzicht','projects'),stat('Te controleren',state.inbox.filter(i=>i.state!=='Verwerkt').length,'Maildocumenten','inbox'),stat('Uren',state.work.reduce((s,w)=>s+w.hours,0)+'u','Geregistreerd','work'),stat('Verkoopdocumenten',state.sales.length,'Offertes en facturen','sales'));c.append(g);
  const cols=mk('div','cols');cols.append(list(panel('Komende planning',button('Alles',()=>go('planning'))),state.projects.filter(p=>p.date&&p.state!=='Afgerond').sort((a,b)=>a.date.localeCompare(b.date)).slice(0,3),projectRow),list(panel('Mail ter controle',button('Alles',()=>go('inbox'))),state.inbox.filter(x=>x.state!=='Verwerkt'),inboxRow));c.append(cols);return
 }
 const info={projects:'Maak een aanvraag aan, plan een klus in of rond hem af.',planning:'Plan projecten in en wijzig de datum via Open.',inbox:'Simuleer de import van een voorbeeldfactuur. Controleer bedragen en markeer documenten als verwerkt.',work:'Leg uren of werkzaamheden per project en medewerker vast.',sales:'Maak een offerte of factuur. Verzenden wordt in deze demo alleen gesimuleerd.',stock:'Houd materiaalvoorraad bij en zie wanneer voorraad laag is.'};
 c.append(mk('p','notice',info[page]));
 const p=panel(labels[page]);const source=page==='planning'?state.projects.filter(x=>x.date).sort((a,b)=>a.date.localeCompare(b.date)):state[page];const renderer={projects:projectRow,planning:projectRow,inbox:inboxRow,work:workRow,sales:salesRow,stock:stockRow}[page];
 const search=mk('input','search');search.type='search';search.placeholder='Zoeken...';search.setAttribute('aria-label','Zoeken');const results=mk('div');p.append(search,results);const fill=()=>{results.replaceChildren();list(results,source.filter(x=>Object.values(x).join(' ').toLowerCase().includes(search.value.toLowerCase())),renderer)};search.oninput=fill;fill();c.append(p)
}

function renderAutoDemo(c){
 c.append(mk('p','notice','Dit is een simulatie. In de bedrijfsapp komen voorstellen en acties automatisch uit je eigen projecten en documenten.'));
 const p=panel('Acties klaar voor controle');
 const pending=state.projects.filter(x=>['Aanvraag','Afgerond'].includes(x.state)&&!state.sales.some(s=>s.project===x.id&&s.type===(x.state==='Afgerond'?'Factuur':'Offerte')));
 for(const x of pending){const type=x.state==='Afgerond'?'Factuur':'Offerte';p.append(item(type+'voorstel · '+x.name,'Klant en project alvast ingevuld',pill('Voorbereid','good'),button('Controleer voorstel',()=>{openForm('sales',{id:uid(),name:type+' '+x.name,client:x.client,type,amount:0,state:'Concept',project:x.id});edit=null;demoPrep=x.id},'primary')))}
 for(const d of state.inbox.filter(x=>x.state!=='Verwerkt'))p.append(item('Document controleren',d.name,pill('Controle','warn'),button('Open',()=>openForm('inbox',d))));
 for(const q of state.sales.filter(x=>x.state==='Concept'))p.append(item('Concept '+q.type.toLowerCase(),q.name,pill('Concept','warn'),button('Open',()=>openForm('sales',q))));
 for(const m of state.stock.filter(x=>x.amount<=x.min))p.append(item('Voorraad aanvullen',m.name+' · '+m.amount+' resterend',pill('Bijbestellen','warn'),button('Open',()=>openForm('stock',m))));
 if(p.children.length===1)p.append(mk('p','empty','Geen open acties.'));
 c.append(p);const assistant=panel('Slimme assistent');assistant.append(mk('p','muted','Kies een vraag over het voorbeeldbedrijf. Geen externe AI of echte klantgegevens.'));
 const out=mk('p','notice','Kies een vraag.');const actions=mk('div','filters');actions.append(button('Welke projecten lopen?',()=>{out.textContent=state.projects.filter(x=>x.state!=='Afgerond').map(x=>x.name+' ('+x.state+')').join(' · ')||'Geen actieve projecten.'}),button('Hoeveel uren?',()=>{out.textContent=state.work.reduce((n,w)=>n+w.hours,0)+' uur geregistreerd.'}),button('Welke documenten controleren?',()=>{out.textContent=state.inbox.filter(x=>x.state!=='Verwerkt').length+' documenten te controleren.'}));assistant.append(actions,out);c.append(assistant)
}

function importMail(){if(state.mailImported){notice('Deze voorbeeldmail was al geïmporteerd. Geen duplicaat toegevoegd.');return}state.mailImported=true;state.inbox.unshift({id:uid(),name:'Factuur bevestigingsmateriaal',vendor:'Demo Bouwshop',amount:302.5,type:'Inkoopfactuur',state:'Te controleren'});render();notice('Voorbeeldfactuur toegevoegd. Open hem om de gevonden gegevens te controleren.')}
function field(id,label,value,type='text',options){const f=mk('div','field'),l=mk('label','',label),n=mk(options?'select':type==='textarea'?'textarea':'input');n.id=id;l.htmlFor=id;n.required=true;if(options){options.forEach(o=>{const opt=mk('option','',Array.isArray(o)?o[1]:o);opt.value=Array.isArray(o)?o[0]:o;n.append(opt)})}else if(type!=='textarea'){n.type=type;if(type==='number'){n.min='0';n.step='0.01'}}n.value=value??'';f.append(l,n);$('fields').append(f)}
function openForm(kind,r=null){
 demoPrep=null;edit=r;formKind=kind;$('fields').replaceChildren();$('formTitle').textContent=kind==='inbox'?'Document controleren':(r?'Wijzigen':'Toevoegen')+' · '+labels[kind];
 if(kind==='projects'){field('name','Project',r?.name);field('client','Klant',r?.client);field('location','Locatie',r?.location);field('date','Datum',r?.date||shift(1),'date');field('state','Status',r?.state||'Aanvraag','text',['Aanvraag','Ingepland','In uitvoering','Afgerond'])}
 if(kind==='inbox'){field('name','Documentnaam',r.name);field('vendor','Leverancier',r.vendor);field('amount','Totaal (€)',r.amount,'number');field('state','Controle',r.state,'text',['Te controleren','Verwerkt'])}
 if(kind==='work'){field('project','Project',r?.project||state.projects[0]?.id,'text',state.projects.map(p=>[p.id,p.name]));field('kind','Type',r?.kind||'Uren','text',['Uren','Werkbon']);field('employee','Medewerker',r?.employee);field('date','Datum',r?.date||today(),'date');field('name','Werkzaamheden',r?.name,'textarea');field('hours','Uren (0 bij werkbon)',r?.hours??0,'number');field('state','Status',r?.state||'Open','text',['Open','Geregistreerd','Afgerond'])}
 if(kind==='sales'){field('name','Onderwerp',r?.name);field('client','Klant',r?.client);field('type','Type',r?.type||'Offerte','text',['Offerte','Factuur']);field('amount','Totaal (€)',r?.amount??0,'number');field('state','Status',r?.state||'Concept','text',['Concept','Verzonden (demo)','Betaald (demo)'])}
 if(kind==='stock'){field('name','Materiaal',r?.name);field('amount','Aantal',r?.amount??0,'number');field('min','Minimumvoorraad',r?.min??0,'number')}
 $('dialog').showModal()
}
$('form').onsubmit=e=>{e.preventDefault();const p={id:edit?.id||uid()};$('fields').querySelectorAll('input,select,textarea').forEach(n=>p[n.id]=n.type==='number'?Number(n.value):n.value.trim());if(formKind==='work'&&p.kind==='Werkbon')p.hours=0;if(demoPrep)p.project=demoPrep;if(edit)Object.assign(edit,p);else state[formKind].unshift(p);demoPrep=null;$('dialog').close();render();notice('Opgeslagen in de demo. Geen echte gegevens gewijzigd.')};
$('cancel').onclick=()=>$('dialog').close();$('reset').onclick=()=>{if(confirm('Alle demo-wijzigingen terugzetten?')){state=seed();go('home');notice('Demo hersteld.')}};$('nav').querySelectorAll('[data-page]').forEach(b=>b.onclick=()=>go(b.dataset.page));go('home');
