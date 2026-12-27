
import { createClient } from "npm:@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_ANON_KEY =
  Deno.env.get("SUPABASE_ANON_KEY") ??
  Deno.env.get("SUPABASE_PUBLISHABLE_KEY")!;

const SERVICE_ROLE_KEY = Deno.env.get("OPTIVIO_SERVICE_ROLE_KEY")!;

const GOOGLE_CLIENT_ID = Deno.env.get("GOOGLE_CLIENT_ID")!;
const GOOGLE_CLIENT_SECRET = Deno.env.get("GOOGLE_CLIENT_SECRET")!;
const TOKEN_ENCRYPTION_KEY = Deno.env.get("TOKEN_ENCRYPTION_KEY")!;

const REDIRECT_URI =
  "https://vcgcowklqvfektlyzmia.supabase.co/functions/v1/gmail-connect";

const corsHeaders = {
  "Access-Control-Allow-Origin": "https://opti-vio.online",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
});

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (char) => {
    const replacements: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };
    return replacements[char];
  });
}

function html(message: string, status = 200) {
  return new Response(
    `<!doctype html>
    <html>
      <head><meta charset="utf-8"><title>Optivio</title></head>
      <body style="font-family:Arial,sans-serif;padding:40px;text-align:center">
        <h2>${escapeHtml(message)}</h2>
        <p>Je kunt dit venster sluiten en teruggaan naar Optivio.</p>
        <script>
          setTimeout(() => {
            if (window.opener) window.close();
          }, 3000);
        </script>
      </body>
    </html>`,
    {
      status,
      headers: { ...corsHeaders, "Content-Type": "text/html; charset=utf-8" },
    },
  );
}

function base64(bytes: Uint8Array) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function normalizeId(value: unknown): string {
  return String(value ?? "").trim().toLowerCase();
}

function randomState() {
  return base64(crypto.getRandomValues(new Uint8Array(32)))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
}

async function encryptToken(value: string): Promise<string> {
  if (!TOKEN_ENCRYPTION_KEY || TOKEN_ENCRYPTION_KEY.length < 32) {
    throw new Error("TOKEN_ENCRYPTION_KEY moet minimaal 32 tekens bevatten.");
  }

  const keyBytes = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(TOKEN_ENCRYPTION_KEY),
  );

  const key = await crypto.subtle.importKey(
    "raw",
    keyBytes,
    { name: "AES-GCM" },
    false,
    ["encrypt"],
  );

  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    new TextEncoder().encode(value),
  );

  const combined = new Uint8Array(iv.length + encrypted.byteLength);
  combined.set(iv);
  combined.set(new Uint8Array(encrypted), iv.length);

  return base64(combined);
}

async function checkCompanyMembership(
  companyId: string,
  userId: string,
) {
  const { data, error } = await admin
    .from("company_members")
    .select("company_id,user_id,role")
    .eq("user_id", userId);

  if (error) {
    console.error("MEMBERSHIP DATABASE ERROR:", error.message);
    return { found: false, databaseError: true, membershipCount: 0 };
  }

  const rows = data ?? [];
  const match = rows.find(
    (row) => normalizeId(row.company_id) === normalizeId(companyId),
  );

  console.info("MEMBERSHIP CHECK:", {
    userId,
    requestedCompanyId: companyId,
    membershipCount: rows.length,
    membershipFound: Boolean(match),
    matchingRole: match?.role ?? null,
  });

  return {
    found: Boolean(match && ["owner", "admin"].includes(match.role)),
    databaseError: false,
    membershipCount: rows.length,
  };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    if (
      !SUPABASE_URL ||
      !SUPABASE_ANON_KEY ||
      !SERVICE_ROLE_KEY ||
      !GOOGLE_CLIENT_ID ||
      !GOOGLE_CLIENT_SECRET ||
      !TOKEN_ENCRYPTION_KEY
    ) {
      console.error("Configuratie ontbreekt: controleer Supabase Secrets.");
      return json(
        { error: "De Gmail-koppeling is nog niet volledig ingesteld." },
        500,
      );
    }

    if (req.method === "POST") {
      const authHeader = req.headers.get("Authorization");

      if (!authHeader?.startsWith("Bearer ")) {
        return json({ error: "Je bent niet ingelogd." }, 401);
      }

      const jwt = authHeader.slice(7);

      const userClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
        auth: { persistSession: false },
        global: {
          headers: { Authorization: `Bearer ${jwt}` },
        },
      });

      const { data: userData, error: userError } =
        await userClient.auth.getUser(jwt);

      if (userError || !userData.user) {
        console.error("USER AUTH ERROR:", userError?.message);
        return json(
          { error: "Je sessie is ongeldig. Log opnieuw in." },
          401,
        );
      }

      const body = await req.json();
      const companyId =
        typeof body.company_id === "string" ? body.company_id.trim() : "";

      if (!companyId) {
        return json({ error: "Bedrijfs-ID ontbreekt." }, 400);
      }

      const userId = userData.user.id;
      const membership = await checkCompanyMembership(companyId, userId);

      if (membership.databaseError) {
        return json(
          { error: "De databasecontrole is mislukt. Bekijk de Supabase-logs." },
          500,
        );
      }

      if (!membership.found) {
        return json(
          {
            error: "Lidmaatschap niet gevonden.",
            membership_count: membership.membershipCount,
          },
          403,
        );
      }

      const state = randomState();
      const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();

      const { error: stateError } = await admin.from("oauth_states").insert({
        state,
        company_id: companyId,
        user_id: userId,
        provider: "google",
        expires_at: expiresAt,
      });

      if (stateError) {
        console.error("OAUTH STATE INSERT ERROR:", stateError.message);
        return json(
          { error: "Kon de Google-koppeling niet starten." },
          500,
        );
      }

      const googleUrl = new URL("https://accounts.google.com/o/oauth2/v2/auth");
      googleUrl.search = new URLSearchParams({
        client_id: GOOGLE_CLIENT_ID,
        redirect_uri: REDIRECT_URI,
        response_type: "code",
        scope:
          "https://www.googleapis.com/auth/gmail.readonly https://www.googleapis.com/auth/gmail.send",
        access_type: "offline",
        prompt: "consent",
        state,
      }).toString();

      const url = googleUrl.toString();

      return json({ url, auth_url: url, authUrl: url });
    }

    if (req.method === "GET") {
      const callbackUrl = new URL(req.url);
      const code = callbackUrl.searchParams.get("code");
      const state = callbackUrl.searchParams.get("state");
      const googleError = callbackUrl.searchParams.get("error");

      if (googleError) {
        console.error("GOOGLE OAUTH ERROR:", googleError);
        return html("Google heeft de koppeling geannuleerd.", 400);
      }

      if (!code || !state) {
        return html("De Google-aanvraag is onvolledig.", 400);
      }

      const { data: stateRow, error: stateError } = await admin
        .from("oauth_states")
        .select("company_id,user_id,expires_at")
        .eq("state", state)
        .eq("provider", "google")
        .maybeSingle();

      if (stateError || !stateRow) {
        console.error(
          "OAUTH STATE ERROR:",
          stateError?.message ?? "State niet gevonden",
        );
        return html("Deze koppellink is ongeldig of al gebruikt.", 400);
      }

      await admin.from("oauth_states").delete().eq("state", state);

      if (new Date(stateRow.expires_at).getTime() < Date.now()) {
        return html("Deze koppellink is verlopen. Probeer opnieuw.", 400);
      }

      const membership = await checkCompanyMembership(
        stateRow.company_id,
        stateRow.user_id,
      );

      if (!membership.found) {
        return html("Je hebt geen toegang meer tot dit bedrijf.", 403);
      }

      const tokenResponse = await fetch(
        "https://oauth2.googleapis.com/token",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/x-www-form-urlencoded",
          },
          body: new URLSearchParams({
            code,
            client_id: GOOGLE_CLIENT_ID,
            client_secret: GOOGLE_CLIENT_SECRET,
            redirect_uri: REDIRECT_URI,
            grant_type: "authorization_code",
          }),
        },
      );

      const tokens = await tokenResponse.json();

      if (!tokenResponse.ok || !tokens.access_token) {
        console.error(
          "GOOGLE TOKEN ERROR:",
          tokens.error ?? "Geen access token",
        );
        return html("Google kon de koppeling niet afronden.", 400);
      }

      const profileResponse = await fetch(
        "https://gmail.googleapis.com/gmail/v1/users/me/profile",
        {
          headers: {
            Authorization: `Bearer ${tokens.access_token}`,
          },
        },
      );

      const profile = await profileResponse.json();

      if (!profileResponse.ok || !profile.emailAddress) {
        console.error(
          "GMAIL PROFILE ERROR:",
          profile.error?.message ?? "Geen e-mailadres",
        );
        return html("Het Gmail-adres kon niet worden opgehaald.", 400);
      }

      const { data: existing, error: existingError } = await admin
        .from("company_integrations")
        .select("refresh_token_encrypted,account_email")
        .eq("company_id", stateRow.company_id)
        .eq("provider", "google")
        .maybeSingle();

      if (existingError) {
        console.error("EXISTING INTEGRATION ERROR:", existingError.message);
        return html(
          "De bestaande Gmail-koppeling kon niet worden gecontroleerd.",
          500,
        );
      }

      const encryptedAccessToken = await encryptToken(tokens.access_token);

      let encryptedRefreshToken =
        (String(existing?.account_email ?? '').toLowerCase() === String(profile.emailAddress).toLowerCase() ? existing?.refresh_token_encrypted : null) ?? null;

      if (tokens.refresh_token) {
        encryptedRefreshToken = await encryptToken(tokens.refresh_token);
      }

      if (!encryptedRefreshToken) return html("Google heeft geen blijvende toegang verleend. Koppel opnieuw met toestemming.", 400);

      const { error: saveError } = await admin
        .from("company_integrations")
        .upsert(
          {
            company_id: stateRow.company_id,
            provider: "google",
            account_email: profile.emailAddress,
            access_token_encrypted: encryptedAccessToken,
            refresh_token_encrypted: encryptedRefreshToken,
            token_expires_at: new Date(
              Date.now() + (tokens.expires_in ?? 3600) * 1000,
            ).toISOString(),
            scopes: (tokens.scope ?? "").split(" ").filter(Boolean),
            updated_at: new Date().toISOString(),
          },
          { onConflict: "company_id,provider" },
        );

      if (saveError) {
        console.error("SAVE INTEGRATION ERROR:", saveError.message);
        return html("De Gmail-gegevens konden niet worden opgeslagen.", 500);
      }

      return html(`Gmail is gekoppeld: ${profile.emailAddress}`);
    }

    return json({ error: "Methode niet toegestaan." }, 405);
  } catch (error) {
    console.error(
      "GMAIL CONNECT ERROR:",
      error instanceof Error ? error.message : "Onbekende fout",
    );

    return json(
      { error: "Er ging iets mis bij het koppelen van Gmail." },
      500,
    );
  }
});

