import { createClient } from "npm:@supabase/supabase-js@2";
import { getDocumentProxy, extractText } from "npm:unpdf@3.1.0";
import { normalizeText, plainHtml, classify, extractDocument } from "./extract.mjs";

const URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE = Deno.env.get("OPTIVIO_SERVICE_ROLE_KEY")!;
const CLIENT = Deno.env.get("GOOGLE_CLIENT_ID")!;
const SECRET = Deno.env.get("GOOGLE_CLIENT_SECRET")!;
const ENCRYPTION = Deno.env.get("TOKEN_ENCRYPTION_KEY")!;
const admin = createClient(URL, SERVICE, {auth:{persistSession:false,autoRefreshToken:false}});
const cors={"Access-Control-Allow-Origin":"https://opti-vio.online","Access-Control-Allow-Headers":"authorization,x-client-info,apikey,content-type","Access-Control-Allow-Methods":"POST, OPTIONS","Content-Type":"application/json","Cache-Control":"no-store"};
const reply=(object:unknown,status=200)=>new Response(JSON.stringify(object),{status,headers:cors});
const bytes=(s:string)=>Uint8Array.from(atob(s.replace(/-/g,"+").replace(/_/g,"/").padEnd(Math.ceil(s.length/4)*4,"=")),c=>c.charCodeAt(0));
const utf=(s:string)=>new TextDecoder().decode(bytes(s));
async function key(){return crypto.subtle.importKey("raw",await crypto.subtle.digest("SHA-256",new TextEncoder().encode(ENCRYPTION)),{name:"AES-GCM"},false,["decrypt","encrypt"]);}
async function decrypt(s:string){const b=bytes(s);return new TextDecoder().decode(await crypto.subtle.decrypt({name:"AES-GCM",iv:b.slice(0,12)},await key(),b.slice(12)));}
async function encrypt(s:string){const iv=crypto.getRandomValues(new Uint8Array(12));const data=new Uint8Array(await crypto.subtle.encrypt({name:"AES-GCM",iv},await key(),new TextEncoder().encode(s)));let all=new Uint8Array(iv.length+data.length);all.set(iv);all.set(data,iv.length);return btoa(String.fromCharCode(...all));}
const gmail=async(path:string,token:string)=>{const res=await fetch("https://gmail.googleapis.com/gmail/v1/users/me/"+path,{headers:{Authorization:"Bearer "+token},signal:AbortSignal.timeout(15000)});if(!res.ok)throw Error(res.status===401?"Gmail-toegang verlopen. Koppel Gmail opnieuw.":'Gmail kon niet worden opgehaald ('+res.status+').');return await res.json()};
function parts(p:any, out:any[]=[]){if(p){out.push(p);for(const q of p.parts??[])parts(q,out);}return out}
function header(p:any,name:string){return String(p?.headers?.find((h:any)=>h.name?.toLowerCase()===name.toLowerCase())?.value??"")}
async function pdfText(messageId:string,p:any,token:string){const size=Number(p.body?.size||0);if(size>4*1024*1024)return {text:"",issue:"PDF is groter dan 4 MB; controleer handmatig."};
  let doc:any;
  try{const data=p.body?.data??(p.body?.attachmentId?(await gmail("messages/"+encodeURIComponent(messageId)+"/attachments/"+encodeURIComponent(p.body.attachmentId),token)).data:null);
    if(!data||typeof data!=="string"||data.length>6*1024*1024)return {text:"",issue:"PDF kon niet veilig worden geladen."};
    doc=await getDocumentProxy(bytes(data),{isEvalSupported:false});
    if(doc.numPages>20)return {text:"",issue:"PDF heeft meer dan 20 pagina's; controleer handmatig."};
    const result=await extractText(doc,{mergePages:true});
    const text=normalizeText(result.text);
    return {text,issue:text.length<15?"Geen tekstlaag; scan/OCR handmatig controleren.":null};
  }catch{return {text:"",issue:"PDF niet leesbaar; controleer bijlage handmatig."};}
  finally{try{await doc?.loadingTask?.destroy();}catch{}}
}
Deno.serve(async(req)=>{
  if(req.method==="OPTIONS")return new Response(null,{status:204,headers:cors});
  if(req.method!=="POST")return reply({error:"Gebruik POST."},405);
  try{
    if(!URL||!SERVICE||!CLIENT||!SECRET||!ENCRYPTION)return reply({error:"Serverinstellingen ontbreken."},500);
    const auth=req.headers.get("Authorization");
    if(!auth?.startsWith("Bearer "))return reply({error:"Log eerst in."},401);
    const {data:user,error:authError}=await admin.auth.getUser(auth.slice(7));
    if(authError||!user.user)return reply({error:"Ongeldige sessie."},401);
    const body=await req.json();const company=String(body.company_id||"");
    if(!/^[a-f0-9-]{36}$/i.test(company))return reply({error:"Bedrijf ontbreekt."},400);
    const {data:member,error:memberError}=await admin.from("company_members").select("role").eq("company_id",company).eq("user_id",user.user.id).maybeSingle();
    if(memberError||!member||!["owner","admin"].includes(member.role))return reply({error:"Alleen eigenaren en beheerders mogen Gmail importeren."},403);
    const {data:integration,error:integrationError}=await admin.from("company_integrations").select("account_email,access_token_encrypted,refresh_token_encrypted,token_expires_at").eq("company_id",company).eq("provider","google").maybeSingle();
    if(integrationError||!integration?.refresh_token_encrypted)return reply({error:"Koppel Gmail eerst of opnieuw."},404);
    let token:string;
    if(integration.access_token_encrypted&&new Date(integration.token_expires_at||0).getTime()>Date.now()+60000)token=await decrypt(integration.access_token_encrypted);
    else{
      const rt=await decrypt(integration.refresh_token_encrypted);
      const refreshed=await fetch("https://oauth2.googleapis.com/token",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({client_id:CLIENT,client_secret:SECRET,refresh_token:rt,grant_type:"refresh_token"}),signal:AbortSignal.timeout(12000)});
      const result=await refreshed.json();if(!refreshed.ok||!result.access_token)return reply({error:"Gmail-sessie verlopen. Koppel Gmail opnieuw."},409);
      token=result.access_token;
      const profile=await gmail("profile",token);
      if(String(profile.emailAddress||"").toLowerCase()!==String(integration.account_email||"").toLowerCase())return reply({error:"Gmail-account wijkt af. Koppel het juiste account opnieuw."},409);
      const {error}=await admin.from("company_integrations").update({access_token_encrypted:await encrypt(token),token_expires_at:new Date(Date.now()+Number(result.expires_in||3600)*1000).toISOString(),updated_at:new Date().toISOString()}).eq("company_id",company).eq("provider","google").eq("account_email",integration.account_email);
      if(error)return reply({error:"Gmail-sessie kon niet worden opgeslagen."},500);
    }
    const profile=await gmail("profile",token);
    if(String(profile.emailAddress||"").toLowerCase()!==String(integration.account_email||"").toLowerCase())return reply({error:"Gmail-account wijkt af. Koppel opnieuw."},409);
    const params=new URLSearchParams({maxResults:"10",q:"newer_than:90d {factuur invoice offerte quotation prijsopgave factuurnummer offertenummer} -in:trash -in:spam -in:sent"});
    if(typeof body.page_token==="string"&&body.page_token.length<1000)params.set("pageToken",body.page_token);
    const list=await gmail("messages?"+params.toString(),token);let invoices=0,offers=0,requests=0,emails=0,skipped=0,duplicates=0,review=0;
    for(const entry of list.messages??[]){
      try{
        const id=String(entry.id);const detail=await gmail("messages/"+encodeURIComponent(id)+"?format=full",token);
        const subject=header(detail.payload,"Subject").slice(0,500);const sender=header(detail.payload,"From").slice(0,300);
        const all=parts(detail.payload);const plain=all.filter(p=>p.mimeType==="text/plain"&&p.body?.data&&!p.filename).map(p=>utf(p.body.data)).join("\n");
        const html=all.filter(p=>p.mimeType==="text/html"&&p.body?.data&&!p.filename).map(p=>plainHtml(utf(p.body.data))).join("\n");
        const mailText=normalizeText(plain||html);
        const candidates:any[]=[];
        const pdfParts=all.filter(p=>p.filename&&(/\.pdf$/i.test(p.filename)||p.mimeType==="application/pdf")).slice(0,4);
        for(const [i,p] of pdfParts.entries()){
          const pdf=await pdfText(id,p,token);
          const extracted=extractDocument({subject,filename:String(p.filename),text:pdf.text||mailText,sender,pdfIssue:pdf.issue});
          if(["invoice","offer"].includes(extracted.type))candidates.push({data:extracted,file:String(p.filename).slice(0,255),key:String(p.partId??i)});
        }
        const category=classify(subject,"",mailText);
        if(!candidates.length&&["invoice","offer"].includes(category)){candidates.push({data:extractDocument({subject,text:mailText,sender,pdfIssue:pdfParts.length?"Bijlage niet automatisch herkend; controleer bronmail.":null}),file:null,key:"body"});}
        if(!candidates.length&&category!=="request"){skipped++;continue;}
        const received=new Date(Number(detail.internalDate)||Date.now()).toISOString();
        // Keep only relevant company emails. Never transmit mail content to an AI service.
        const {data:mail,error:mailError}=await admin.from("company_emails").upsert({company_id:company,provider_message_id:id,sender,subject,received_at:received,body_text:mailText.slice(0,15000),category:candidates[0]?.data.type==="invoice"?"factuur":candidates.length?"offerte":"offerteaanvraag"},{onConflict:"company_id,provider_message_id"}).select("id").single();
        if(mailError||!mail){skipped++;continue;}emails++;
        if(category==="request"&&!candidates.length){
          const {data:found}=await admin.from("company_tasks").select("id").eq("company_id",company).eq("source_email_id",mail.id).limit(1);
          if(!found?.length){const {error}=await admin.from("company_tasks").insert({company_id:company,source_email_id:mail.id,title:subject||"Offerteaanvraag",description:mailText.slice(0,5000),supplier:sender,task_type:"offer",workflow_status:"incoming",status:"open"});if(!error)requests++;else skipped++;}
        }
        for(const item of candidates){
          const d=item.data;
          const {data:old}=await admin.from("company_documents").select("id,file_name,document_type").eq("company_id",company).eq("source_email_id",mail.id).is("import_key",null);
          if(old?.some((x:any)=>x.document_type===d.type&&(x.file_name===item.file||!x.file_name))){duplicates++;continue;}
          const {data:rows,error}=await admin.from("company_documents").upsert({company_id:company,source_email_id:mail.id,import_key:id+":"+item.key,document_type:d.type,supplier:d.supplier,invoice_number:d.number,document_date:d.docDate,due_date:d.dueDate,amount_ex_vat:d.net,vat_amount:d.vat,total_amount:d.total,currency:d.currency,file_name:item.file,processing_status:"review",confidence:d.confidence,extracted_data:{source:item.file?"pdf":"mail",source_subject:subject,source_sender:sender,pdf_issue:d.pdfIssue,excerpt:d.excerpt}},{onConflict:"company_id,import_key",ignoreDuplicates:true}).select("id");
          if(error){skipped++;continue;}if(!rows?.length){duplicates++;continue;}
          if(d.type==="invoice")invoices++;else offers++;if(d.pdfIssue||d.total===null)review++;
        }
      }catch{skipped++;}
    }
    return reply({success:true,emails_processed:emails,invoices_created:invoices,offers_created:offers,tasks_created:requests,emails_skipped:skipped,duplicates,needs_review:review,next_page_token:list.nextPageToken||null,message:"Import afgerond. Controleer herkende documenten."});
  }catch(error){return reply({error:error instanceof Error?error.message:"Import mislukt."},500)}
});
