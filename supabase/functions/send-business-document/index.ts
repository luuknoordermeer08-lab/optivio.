import { createClient } from "npm:@supabase/supabase-js@2";
import { PDFDocument, StandardFonts, rgb } from "npm:pdf-lib@1.17.1";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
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

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  try {
    const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    if (!token) return json({ error: "Je bent niet ingelogd." }, 401);
    const url = Deno.env.get("SUPABASE_URL")!;
    const anon = Deno.env.get("SUPABASE_ANON_KEY")!;
    const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const resend = Deno.env.get("RESEND_API_KEY");
    const from = Deno.env.get("EMAIL_FROM");
    if (!resend || !from) return json({ error: "E-mail is nog niet geconfigureerd. Stel RESEND_API_KEY en EMAIL_FROM in bij Supabase Edge Function Secrets." }, 503);

    const userClient = createClient(url, anon, { global: { headers: { Authorization: "Bearer " + token } }, auth: { persistSession: false, autoRefreshToken: false } });
    const { data: userData, error: userError } = await userClient.auth.getUser(token);
    if (userError || !userData.user) return json({ error: "Je sessie is ongeldig. Log opnieuw in." }, 401);
    const { company_id, document_id } = await req.json();
    if (typeof company_id !== "string" || typeof document_id !== "string") return json({ error: "Bedrijf of document ontbreekt." }, 400);

    const admin = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data: membership, error: membershipError } = await admin.from("company_members").select("role").eq("company_id", company_id).eq("user_id", userData.user.id).maybeSingle();
    if (membershipError || !membership || !["owner", "admin"].includes(membership.role)) return json({ error: "Je hebt geen rechten om e-mails voor dit bedrijf te versturen." }, 403);

    const { data: record, error: recordError } = await admin.from("company_data").select("id,data").eq("id", document_id).eq("company_id", company_id).maybeSingle();
    if (recordError || !record?.data) return json({ error: "Document niet gevonden voor dit bedrijf." }, 404);
    const d = record.data as Record<string, any>;
    if (!["quote", "invoice"].includes(d.type)) return json({ error: "Dit documenttype kan niet worden verstuurd." }, 400);
    const to = safe(d.email, 254);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) return json({ error: "Vul eerst een geldig e-mailadres van de klant in." }, 400);
    if (!Array.isArray(d.items) || !d.items.length) return json({ error: "Het document bevat geen regels." }, 400);

    const { data: company } = await admin.from("companies").select("name").eq("id", company_id).maybeSingle();
    const companyName = safe(company?.name || "Bedrijf", 120);
    const pdf = await makePdf(d, companyName);
    const filename = safe(d.number || "document", 60).replace(/[^a-zA-Z0-9_-]/g, "_") + ".pdf";
    const kind = d.type === "invoice" ? "factuur" : "offerte";
    const subject = kind.charAt(0).toUpperCase() + kind.slice(1) + " " + safe(d.number, 60) + " - " + companyName;
    const html = '<div style="font-family:Arial,sans-serif;color:#243746;max-width:620px;margin:auto"><h2 style="color:#087da5">Uw ' + kind + '</h2><p>Beste ' + safe(d.customer, 120) + ',</p><p>In de bijlage vindt u ' + (d.type === "invoice" ? "uw factuur" : "onze offerte") + ' <strong>' + safe(d.number, 60) + '</strong>.</p><p><strong>Totaal inclusief btw: ' + money(d.total) + '</strong></p><p>Met vriendelijke groet,<br>' + companyName + '</p></div>';

    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: "Bearer " + resend, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to: [to], subject, html, attachments: [{ filename, content: toBase64(pdf) }] }),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
      console.error("Resend error", result);
      return json({ error: result.message || "De e-mailprovider kon de e-mail niet versturen." }, 502);
    }
    const updated = { ...d, status: "sent", email_sent_at: new Date().toISOString(), email_message_id: result.id || null, updated_at: new Date().toISOString() };
    const { error: updateError } = await admin.from("company_data").update({ data: updated }).eq("id", document_id).eq("company_id", company_id);
    if (updateError) console.error("Document status update failed", updateError);
    return json({ success: true, message_id: result.id || null, status_updated: !updateError });
  } catch (error) {
    console.error("send-business-document error", error);
    return json({ error: error instanceof Error ? error.message : "Onbekende serverfout." }, 500);
  }
});
