import {createClient} from "npm:@supabase/supabase-js@2.49.4";
const headers={"Access-Control-Allow-Origin":"https://opti-vio.online","Access-Control-Allow-Methods":"POST, OPTIONS","Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info","Content-Type":"application/json","Cache-Control":"no-store","Vary":"Origin"};
const send=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers});
Deno.serve(async req=>{
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers});
 if(req.method!=="POST")return send({error:"Methode niet toegestaan."},405);
 try{
 const url=Deno.env.get("SUPABASE_URL"),key=Deno.env.get("OPTIVIO_SERVICE_ROLE_KEY")||Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
 if(!url||!key)return send({error:"Serverconfiguratie ontbreekt."},503);
 const token=req.headers.get("authorization")?.match(/^Bearer\s+([^\s]+)$/i)?.[1];
 if(!token)return send({error:"Log eerst in."},401);
 const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
 const {data:auth,error:authError}=await db.auth.getUser(token);
 if(authError||!auth.user?.email_confirmed_at)return send({error:"Ongeldige sessie."},401);
 const raw=await req.text();if(raw.length>4000)return send({error:"Aanvraag te groot."},413);
 let body;try{body=JSON.parse(raw)}catch{return send({error:"Ongeldige gegevens."},400)}
 if(!body||typeof body!=="object"||Array.isArray(body))return send({error:"Ongeldige gegevens."},400);
 const args={p_actor:auth.user.id,p_company:String(body.company_id||""),p_email:String(body.email||"").trim().toLowerCase(),p_name:String(body.name||"").trim()};
 const prep=await db.rpc("optivio_field_invite",{...args,p_user:null});
 if(prep.error)return send({error:prep.error.code==="42501"?"Geen platformtoegang.":"Controleer de gegevens."},prep.error.code==="42501"?403:400);
 let uid=prep.data?.user_id,invited=false;
 if(!uid){
  const inv=await db.auth.admin.inviteUserByEmail(args.p_email,{redirectTo:"https://opti-vio.online/bedrijf/uitnodiging.html"});
  if(inv.error||!inv.data.user?.id)return send({error:"Uitnodiging niet verzonden. Controleer het adres en de Supabase-mailinstellingen."},400);
  uid=inv.data.user.id;invited=true;
 }
 const result=await db.rpc("optivio_field_invite",{...args,p_user:uid});
 if(result.error)return send({error:invited?"Uitnodiging aangevraagd; koppeling niet gelukt. Probeer hetzelfde adres opnieuw.":"Koppeling mislukt."},409);
 return send({linked:true,invitation_sent:invited});
 }catch{return send({error:"Aanvraag mislukt."},500)}
});
