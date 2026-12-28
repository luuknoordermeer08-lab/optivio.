// Server-background import is intentionally disabled after a network ACL check.
// The existing authenticated super-worker is used for opted-in foreground import.
Deno.serve(()=>new Response(JSON.stringify({error:"Achtergrondimport is niet actief. Open Optivio Bouw om automatisch te importeren."}),{status:410,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}}));
