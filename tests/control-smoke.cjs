const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const root=path.resolve(__dirname,'..'),types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png'};
const server=http.createServer((req,res)=>{const u=new URL(req.url,'http://localhost');let f=path.join(root,u.pathname);if(u.pathname.endsWith('/'))f=path.join(f,'index.html');if(!f.startsWith(root+path.sep)||!fs.existsSync(f)||fs.statSync(f).isDirectory()){res.writeHead(404);res.end();return}res.setHeader('content-type',types[path.extname(f)]||'text/plain');res.end(fs.readFileSync(f))});
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',args:['--no-sandbox']});
 try{
 const p=await browser.newPage({viewport:{width:390,height:844},serviceWorkers:'block'}),errors=[];
 p.on('pageerror',e=>errors.push(e.message));
 const mock=`let session=null;window.supabase={createClient:()=>({auth:{getSession:async()=>({data:{session}}),signInWithPassword:async()=>{session={user:{email:'demo@example.test'}};return {error:null}},onAuthStateChange:()=>{},signOut:async()=>{session=null;return {error:null}}},functions:{invoke:async(n,{body:{action,payload}})=>{if(action==='dashboard')return {data:{companies:[{id:'demo',name:'Demo Bouw',status:'unconfigured',plan:'Optivio Bouw',monthly_cents:0,members:1,owners:1}],payments:[],activity:[],summary:{company_count:1,active_count:0,monthly_cents:0}}};if(action==='company_detail')return {data:{company:{id:'demo',name:'Demo Bouw'},account:{status:'unconfigured'},settings:{feature_flags:{}},members:[{user_id:'u',email:'demo@example.test',role:'owner',verified:true}],health:{gmail_connected:false,projects:0,review:0}}};if(action==='save_company')return {data:{ok:true}};return {data:{ok:true}}}}})};`;
 await p.route('https://cdn.jsdelivr.net/**',r=>r.fulfill({body:mock,contentType:'text/javascript'}));
 await p.goto('http://127.0.0.1:'+server.address().port+'/beheer/');
 await p.fill('#email','demo@example.test');await p.fill('#password','testpassword');await p.click('#loginButton');
 await p.locator('#workspace').waitFor({state:'visible'});
 await p.getByText('Demo Bouw',{exact:true}).first().waitFor();
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 await p.locator('.mobile-nav [data-page="companies"]').click();
 await p.locator('#companyList').getByText('Open bedrijf').click();
 await p.locator('#detail').waitFor({state:'visible'});
 await p.locator('[data-tab="members"]').click();
 await p.locator('#memberList').getByText('demo@example.test',{exact:true}).waitFor();
 await p.locator('[data-tab="brand"]').click();
 assert.equal(await p.locator('[data-feature="bouw_branding"]').isChecked(),false);
 await p.locator('.mobile-nav [data-page="payments"]').click();
 await p.click('#addPayment');await p.locator('#paymentDialog').waitFor({state:'visible'});await p.locator('[data-close="paymentDialog"]').click();
 await p.locator('.mobile-nav [data-page="more"]').click();await p.click('#moreLogout');
 await p.locator('#loginScreen').waitFor({state:'visible'});assert.deepEqual(errors,[]);
 console.log('PASS: mock login, mobile navigation, detail, feature defaults, payment form, logout');
 }finally{await browser.close();server.close()}
})().catch(e=>{console.error(e);server.close();process.exitCode=1});
