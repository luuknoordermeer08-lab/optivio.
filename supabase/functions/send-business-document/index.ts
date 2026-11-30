import { createClient } from "npm:@supabase/supabase-js@2";
import { PDFDocument, StandardFonts, rgb } from "npm:pdf-lib@1.17.1";

const corsHeaders = {
  "Access-Control-Allow-Origin": "https://opti-vio.online",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
const money = (v: unknown) => new Intl.NumberFormat("nl-NL", { style: "currency", currency: "EUR" }).format(Number(v) || 0);
const safe = (v: unknown, max = 500) => String(v ?? "").replace(/[<>]/g, "").trim().slice(0, max);

async function makePdf(d: Record<string, any>, company: string): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  let page = pdf.addPage([595.28, 841.89]);
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const blue = rgb(0.03, 0.39, 0.52);
  let y = 790;
  const draw = (value: string, size = 10, font = regular, color = rgb(0.12, 0.17, 0.21)) => {
    if (y < 65) { page = pdf.addPage([595.28, 841.89]); y = 790; }
    page.drawText(value.slice(0, 105), { x: 48, y, size, font, color });
    y -= size + 8;
  };
  draw(company, 19, bold, blue);
  draw(d.type === "invoice" ? "FACTUUR" : "OFFERTE", 23, bold, blue);
  draw("Nummer: " + safe(d.number, 60) + "    Datum: " + safe(d.date, 30), 10);
  draw("Vervaldatum / geldig tot: " + safe(d.due_date, 30), 10);
  y -= 10;
  draw("KLANT", 9, bold, blue);
  draw(safe(d.customer, 120), 12, bold);
  if (d.address) draw(safe(d.address, 150));
  if (d.email) draw(safe(d.email, 120));
  y -= 15;
  draw("OMSCHRIJVING", 10, bold, blue);
  if (d.subject) draw(safe(d.subject, 140), 11, bold);
  draw("Omschrijving                         Aantal     Prijs p/st       Totaal", 9, bold);
  for (const item of (Array.isArray(d.items) ? d.items : []).slice(0, 60)) {
    const qty = Number(item.quantity) || 0;
    const price = Number(item.unit_price) || 0;
    draw(safe(item.description, 38).padEnd(38) + " " + String(qty).padStart(6) + " " + money(price).padStart(13) + " " + money(qty * price).padStart(13), 8);
  }
  y -= 12;
  draw("Subtotaal: " + money(d.subtotal), 10);
  draw("Korting: - " + money(d.discount), 10);
  draw("BTW (" + (Number(d.vat_rate) || 0) + "%): " + money(d.vat_amount), 10);
  draw("TOTAAL: " + money(d.total), 16, bold, blue);
  y -= 15;
  draw("Opmerkingen / voorwaarden", 10, bold, blue);
  for (const line of safe(d.notes, 900).split(/\r?\n/).slice(0, 12)) draw(line, 9);
  return await pdf.save();
}
function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}
function decodeBase64(value: string): Uint8Array {
  const binary = atob(value);
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}
async function decryptToken(value: string, secret: string): Promise<string> {
  if (!secret || secret.length < 32) throw new Error("TOKEN_ENCRYPTION_KEY ontbreekt of is ongeldig.");
  const combined = decodeBase64(value);
  if (combined.length < 29) throw new Error("De opgeslagen Gmail-token is ongeldig.");
  const iv = combined.slice(0, 12);
  const ciphertext = combined.slice(12);
  const keyBytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(secret));
  const key = await crypto.subtle.importKey("raw", keyBytes, { name: "AES-GCM" }, false, ["decrypt"]);
  const plaintext = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, ciphertext);
  return new TextDecoder().decode(plaintext);
}
function base64UrlUtf8(value: string): string {
  const bytes = new TextEncoder().encode(value);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}
function base64UrlBytes(bytes: Uint8Array): string {
  return toBase64(bytes).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}
function wrapBase64(value: string): string {
  return value.match(/.{1,76}/g)?.join("\r\n") ?? value;
}
function encodeSubject(value: string): string {
  return "=?UTF-8?B?" + toBase64(new TextEncoder().encode(value)) + "?=";
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Methode niet toegestaan." }, 405);
  try {
    const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    if (!token) return json({ error: "Je bent niet ingelogd." }, 401);
    const url = Deno.env.get("SUPABASE_URL")!;
    const anon = Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY")!;
    const service = Deno.env.get("OPTIVIO_SERVICE_ROLE_KEY") ?? Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const googleClientId = Deno.env.get("GOOGLE_CLIENT_ID")!;
    const googleClientSecret = Deno.env.get("GOOGLE_CLIENT_SECRET")!;
    const encryptionKey = Deno.env.get("TOKEN_ENCRYPTION_KEY")!;
    if (!url || !anon || !service || !googleClientId || !googleClientSecret || !encryptionKey) {
      return json({ error: "De Gmail-verzendfunctie is nog niet volledig ingesteld in Supabase Secrets." }, 503);
    }

    const userClient = createClient(url, anon, { global: { headers: { Authorization: "Bearer " + token } }, auth: { persistSession: false, autoRefreshToken: false } });
    const { data: userData, error: userError } = await userClient.auth.getUser(token);
    if (userError || !userData.user) return json({ error: "Je sessie is ongeldig. Log opnieuw in." }, 401);

    const body = await req.json();
    const companyId = typeof body.company_id === "string" ? body.company_id.trim() : "";
    const documentId = typeof body.document_id === "string" ? body.document_id.trim() : "";
    if (!companyId || !documentId) return json({ error: "Bedrijf of document ontbreekt." }, 400);

    const admin = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data: membership, error: membershipError } = await admin.from("company_members").select("role").eq("company_id", companyId).eq("user_id", userData.user.id).maybeSingle();
    if (membershipError || !membership || !["owner", "admin"].includes(membership.role)) return json({ error: "Je hebt geen rechten om e-mails voor dit bedrijf te versturen." }, 403);

    // Zoek eerst op document-ID, zodat we onderscheid kunnen maken tussen
    // een ontbrekend document en een document van een ander bedrijf.
    const { data: record, error: recordError } = await admin
      .from("company_data")
      .select("id,company_id,data")
      .eq("id", documentId)
      .maybeSingle();

    if (recordError) {
      console.error("DOCUMENT LOOKUP ERROR:", recordError.message);
      return json({ error: "Databasefout bij ophalen document: " + recordError.message }, 500);
    }

    if (!record) {
      console.error("DOCUMENT NOT FOUND:", { documentId, companyId });
      return json({ error: "Document-ID niet gevonden in company_data. Vernieuw het dashboard en probeer opnieuw." }, 404);
    }

    if (record.company_id !== companyId) {
      console.error("DOCUMENT COMPANY MISMATCH:", {
        documentId,
        requestedCompanyId: companyId,
        storedCompanyId: record.company_id,
      });
      return json({
        error: "De offerte bestaat, maar hoort bij een ander bedrijf dan het geselecteerde bedrijf. Vernieuw Optivio en probeer opnieuw.",
      }, 403);
    }

    if (!record.data) {
      console.error("DOCUMENT DATA EMPTY:", documentId);
      return json({ error: "Het document bestaat, maar de documentgegevens zijn leeg." }, 422);
    }

    const d = record.data as Record<string, any>;
    if (!["quote", "invoice"].includes(d.type)) return json({ error: "Dit documenttype kan niet worden verstuurd." }, 400);
    const to = safe(d.email, 254);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) return json({ error: "Vul eerst een geldig e-mailadres van de klant in." }, 400);
    if (!Array.isArray(d.items) || !d.items.length) return json({ error: "Het document bevat geen regels." }, 400);

    const { data: integration, error: integrationError } = await admin.from("company_integrations")
      .select("account_email,refresh_token_encrypted")
      .eq("company_id", companyId)
      .eq("provider", "google")
      .maybeSingle();
    if (integrationError) {
      console.error("GMAIL INTEGRATION LOOKUP ERROR:", integrationError.message);
      return json({ error: "De Gmail-koppeling kon niet worden opgehaald." }, 500);
    }
    if (!integration?.refresh_token_encrypted) return json({ error: "Er is nog geen Gmail-account gekoppeld aan dit bedrijf. Koppel Gmail eerst opnieuw." }, 409);

    const refreshToken = await decryptToken(integration.refresh_token_encrypted, encryptionKey);
    const refreshResponse = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: googleClientId,
        client_secret: googleClientSecret,
        refresh_token: refreshToken,
        grant_type: "refresh_token",
      }),
    });
    const refreshed = await refreshResponse.json().catch(() => ({}));
    if (!refreshResponse.ok || !refreshed.access_token) {
      console.error("GOOGLE REFRESH ERROR:", refreshed.error || "Geen access token");
      return json({ error: "Google kon de Gmail-toegang niet vernieuwen. Koppel Gmail opnieuw." }, 401);
    }

    const { data: company } = await admin.from("companies").select("name").eq("id", companyId).maybeSingle();
    const companyName = safe(company?.name || "Bedrijf", 120);
    const pdf = await makePdf(d, companyName);
    const filename = safe(d.number || "document", 60).replace(/[^a-zA-Z0-9_-]/g, "_") + ".pdf";
    const kind = d.type === "invoice" ? "factuur" : "offerte";
    const subject = kind.charAt(0).toUpperCase() + kind.slice(1) + " " + safe(d.number, 60) + " - " + companyName;
    const html = '<div style="font-family:Arial,sans-serif;color:#243746;max-width:620px;margin:auto"><h2 style="color:#087da5">Uw ' + kind + '</h2><p>Beste ' + safe(d.customer, 120) + ',</p><p>In de bijlage vindt u ' + (d.type === "invoice" ? "uw factuur" : "onze offerte") + ' <strong>' + safe(d.number, 60) + '</strong>.</p><p><strong>Totaal inclusief btw: ' + money(d.total) + '</strong></p><p>Met vriendelijke groet,<br>' + companyName + '</p></div>';

    const boundary = "optivio_" + crypto.randomUUID().replace(/-/g, "");
    const pdfBase64 = wrapBase64(toBase64(pdf));
    const mime = [
      "To: " + to,
      "From: " + (integration.account_email || "me"),
      "Subject: " + encodeSubject(subject),
      "MIME-Version: 1.0",
      'Content-Type: multipart/mixed; boundary="' + boundary + '"',
      "",
      "--" + boundary,
      'Content-Type: text/html; charset="UTF-8"',
      "Content-Transfer-Encoding: base64",
      "",
      wrapBase64(toBase64(new TextEncoder().encode(html))),
      "",
      "--" + boundary,
      'Content-Type: application/pdf; name="' + filename + '"',
      "Content-Transfer-Encoding: base64",
      'Content-Disposition: attachment; filename="' + filename + '"',
      "",
      pdfBase64,
      "",
      "--" + boundary + "--",
      "",
    ].join("\r\n");

    const gmailResponse = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
      method: "POST",
      headers: { Authorization: "Bearer " + refreshed.access_token, "Content-Type": "application/json" },
      body: JSON.stringify({ raw: base64UrlUtf8(mime) }),
    });
    const gmailResult = await gmailResponse.json().catch(() => ({}));
    if (!gmailResponse.ok) {
      console.error("GMAIL SEND ERROR:", gmailResult);
      const detail = gmailResult?.error?.message || "";
      if (gmailResponse.status === 403 || /insufficient|scope|permission/i.test(detail)) {
        return json({ error: "Google geeft nog geen toestemming om e-mails te versturen. Open Gmail koppelen opnieuw en geef de nieuwe verzendrechten toestemming." }, 403);
      }
      return json({ error: detail || "Gmail kon de e-mail niet versturen." }, 502);
    }

    const updated = { ...d, status: "sent", email_sent_at: new Date().toISOString(), email_message_id: gmailResult.id || null, email_sent_from: integration.account_email || null, updated_at: new Date().toISOString() };
    const { error: updateError } = await admin.from("company_data").update({ data: updated }).eq("id", documentId).eq("company_id", companyId);
    if (updateError) console.error("Document status update failed", updateError);
    return json({ success: true, message_id: gmailResult.id || null, sender: integration.account_email || null, status_updated: !updateError });
  } catch (error) {
    console.error("send-business-document error", error);
    return json({ error: error instanceof Error ? error.message : "Onbekende serverfout." }, 500);
  }
});