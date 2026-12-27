const { chromium }=require('playwright');
const assert=require('node:assert/strict');
const path=require('node:path');
const http=require('node:http');
const fs=require('node:fs');
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png'};
const root=path.resolve(__dirname,'..');
const server=http.createServer((req,res)=>{const u=new URL(req.url,'http://localhost');let file=path.join(root,u.pathname);if(u.pathname.endsWith('/'))file=path.join(file,'index.html');if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||fs.statSync(file).isDirectory()){res.writeHead(404);res.end();return;}res.setHeader('content-type',types[path.extname(file)]||'text/plain');res.end(fs.readFileSync(file));});
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM || '/usr/bin/chromium',args:['--no-sandbox']});
 try{
 const page=await browser.newPage({viewport:{width:390,height:844},serviceWorkers:'block'});const errors=[];page.on('pageerror',e=>errors.push(e.message));
 let staff=false,logged=false,accepted=false,requests=0;
 const mock=()=>({body:'window.supabase={createClient:()=>({auth:{getSession:async()=>({data:{session:window.__logged?{user:{email:"klant@example.test"}}:null}}),signInWithPassword:async()=>{window.__logged=true;return {data:{},error:null}},signOut:async()=>{window.__logged=false;return {error:null}},signUp:async()=>({data:{session:null}})},from:()=>{const q={select:()=>q,eq:()=>q,order:()=>q,limit:()=>q,maybeSingle:()=>q,then:r=>Promise.resolve({data:[],error:null}).then(r)};return q},rpc:async(n,a)=>{if(n==="optivio_portal_companies")return {data:[{id:"A",name:"Testbedrijf",primary_color:"#087da5"}]};if(n==="optivio_portal_home")return {data:{tasks:[{id:"T",title:"Onderhoud",workflow_status:"planned",planned_start:"2099-01-01T10:00:00Z"}],documents:[{id:"D",number:"OFF-1",type:"quote",status:window.__accepted?"accepted":"sent",total:100,due_date:"2099-01-01",items:[]}]}};if(n==="optivio_portal_accept_quote"){window.__accepted=true;return {data:null}};if(n==="optivio_portal_request"){window.__requests=(window.__requests||0)+1;return {data:null}};if(n==="optivio_portal_staff_companies")return {data:[{id:"A",name:"Testbedrijf",enabled:true}]};if(n==="get_gmail_connection_status")return {data:{connected:false}};return {error:{message:"Onbekend RPC"}}}})};',contentType:'text/javascript'});
 await page.route('https://cdn.jsdelivr.net/**',route=>route.fulfill(mock()));
 await page.goto(base+'/klanten/');await page.locator('#auth').waitFor({state:'visible'});
 await page.fill('#email','klant@example.test');await page.fill('#password','testpassword');await page.click('#authSubmit');await page.locator('#portal').waitFor({state:'visible'});
 assert.equal(await page.locator('#brandName').textContent(),'Testbedrijf');assert.equal(await page.locator('#upcomingCount').textContent(),'1');
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 await page.locator('#nav [data-go="documents"]').click();page.once('dialog',d=>d.accept());await page.getByText('Offerte accepteren',{exact:true}).click();
 await page.getByText('Akkoord',{exact:true}).waitFor();await page.locator('#nav [data-go="request"]').click();await page.fill('#title','Nieuwe klus');await page.fill('#description','Onderhoud uitvoeren');await page.click('#sendRequest');await page.locator('#appointments').waitFor({state:'visible'});assert.equal(await page.evaluate(()=>window.__requests),1);
 await page.click('#logout');await page.locator('#auth').waitFor({state:'visible'});assert.equal(await page.locator('#taskList').textContent(),'');
 await page.goto(base+'/bedrijf/');await page.locator('#auth').waitFor({state:'visible'});await page.fill('#email','admin@example.test');await page.fill('#password','testpassword');await page.click('#login');await page.locator('#workspace').waitFor({state:'visible'});await page.getByText('Geen komende planning. Plan een project in.',{exact:true}).waitFor();
 await page.locator('#mobileNav [data-page=more]').click();await page.locator('#more').waitFor({state:'visible'});assert.equal(await page.locator('[data-page=customers],#customers,#linkForm').count(),0);assert.equal(await page.getByText('Klantenportaal',{exact:true}).count(),0);await page.locator('#more [data-page=materials]').click();await page.locator('#materials').waitFor({state:'visible'});await page.locator('#mobileNav [data-page=inbox]').click();await page.locator('#inbox').waitFor({state:'visible'});assert.equal(await page.getByText('Gmail koppeling',{exact:true}).count(),1);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 assert.deepEqual(errors,[]);console.log('PASS: customer login, requests, quote acceptance, logout, staff login, mobile navigation, no customer portal, mobile width (mock backend)');
 }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);server.close();process.exitCode=1;});
