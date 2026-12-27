import { createClient } from "npm:@supabase/supabase-js@2.49.4";

const cors = {
  "Access-Control-Allow-Origin": "https://opti-vio.online",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Cache-Control": "no-store",
  "Vary": "Origin",
};
const send = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
const allowed = new Set(["dashboard","company_detail","create_company","save_company","save_settings","member_role","member_remove","record_payment","void_payment"]);
class ApiError extends Error {
  status: number;
  constructor(message: string,status=400) { super(message); this.status=status; }
}
Deno.serve(async (req: Request) => {
  if(req.method==="OPTIONS")return new Response(null,{status:204,headers:cors});
  if(req.method!=="POST")return send({error:"Methode niet toegestaan."},405);
  try {
    const url=Deno.env.get("SUPABASE_URL");
    const key=Deno.env.get("OPTIVIO_SERVICE_ROLE_KEY")||Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if(!url||!key)return send({error:"Serverconfiguratie ontbreekt."},503);
    const token=req.headers.get("authorization")?.match(/^Bearer\s+([^\s]+)$/i)?.[1];
    if(!token)return send({error:"Log eerst in."},401);
    const client=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
    const {data:auth,error:authError}=await client.auth.getUser(token);
    if(authError||!auth.user||!auth.user.email_confirmed_at)return send({error:"Ongeldige of onbevestigde inlogsessie."},401);
    async function dispatch(action:string,payload:Record<string,unknown>={}) {
      const {data,error}=await client.rpc("optivio_control",{p_actor:auth.user!.id,p_action:action,p_payload:payload});
      if(error){
        if(error.code==="42501")throw new ApiError("Geen toegang tot Optivio-beheer.",403);
        if(error.code==="P0001")throw new ApiError(error.message);
        if(error.code==="23505")throw new ApiError("Deze registratie bestaat al.",409);
        if(error.code?.startsWith("22")||error.code?.startsWith("23"))throw new ApiError("Controleer de ingevoerde gegevens.");
        console.error("optivio_control database error",error.code);
        throw new ApiError("De aanvraag kon niet worden verwerkt.",500);
      }
      return data;
    }
    const raw=await req.text();
    if(raw.length>24_000)throw new ApiError("Aanvraag te groot.",413);
    let b:Record<string,unknown>;
    try{b=JSON.parse(raw)}catch{throw new ApiError("Ongeldige aanvraag.")}
    if(!b||typeof b!=="object"||Array.isArray(b))throw new ApiError("Ongeldige aanvraag.");
    const action=String(b.action??"");
    const p=(b.payload??{}) as Record<string,unknown>;
    if(!p||typeof p!=="object"||Array.isArray(p))throw new ApiError("Ongeldige gegevens.");
    if(action==="invite_member"){
      // prepare_member also checks platform authorization before a single invite is sent.
      const company_id=String(p.company_id??""), email=String(p.email??"").trim().toLowerCase(), role=String(p.role??"");
      const prepared=await dispatch("prepare_member",{company_id,email,role});
      let user_id=prepared.user_id as string|null;
      let invitation_sent=false;
      if(!user_id){
        const {data,error}=await client.auth.admin.inviteUserByEmail(email,{redirectTo:"https://opti-vio.online/bedrijf/uitnodiging.html"});
        if(error||!data?.user?.id) {
          console.error("Invite failed",error?.code);
          throw new ApiError("Uitnodigingsmail niet verzonden. Controleer het adres en de Supabase-mailinstellingen; probeer daarna opnieuw.",400);
        }
        user_id=data.user.id;invitation_sent=true;
      }
      try {
        const linked=await dispatch("add_member",{company_id,email,role,user_id});
        return send({...linked,invitation_sent,already_invited:!invitation_sent&&prepared.invited&&!prepared.verified});
      } catch(e) {
        if(invitation_sent)throw new ApiError("Uitnodiging verstuurd maar bedrijfstoegang nog niet gekoppeld. Probeer hetzelfde e-mailadres opnieuw te koppelen.",409);
        throw e;
      }
    }
    if(!allowed.has(action))throw new ApiError("Onbekende actie.");
    return send(await dispatch(action,p));
  }catch(e){
    if(e instanceof ApiError)return send({error:e.message},e.status);
    console.error("optivio-control unexpected error",e instanceof Error?e.name:"unknown");
    return send({error:"Er is iets misgegaan. Probeer het opnieuw."},500);
  }
});
