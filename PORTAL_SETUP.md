# Optivio PWA's

- Klanten: `https://opti-vio.online/klanten/`
- Bedrijven: `https://opti-vio.online/bedrijf/` (linkt naar bestaand dashboard)
- Bestaande bestanden zijn niet gewijzigd.

## Eenmalige database-activatie

1. Open project `vcgcowklqvfektlyzmia` in Supabase. Zorg dat het project actief is.
2. Maak een databasebackup en controleer de tabellen `companies`, `company_members`, `company_settings`, `company_data` en `company_tasks` (de migratie sluit aan op de velden die het huidige dashboard gebruikt).
3. Voer `supabase/migrations/20261227013000_customer_portal.sql` als databasebeheerder uit in SQL Editor. De migratie is transactioneel. Er worden geen klantrechten aan bestaande tabellen toegekend.
4. Controleer Authentication > URL Configuration. Zet `https://opti-vio.online/klanten/` op de lijst met toegestane redirect-URL's. E-mailbevestiging moet aan staan. Voor productie: configureer een betrouwbare SMTP-dienst en controleer registratie/bevestiging.
5. Activeer **uitsluitend** bedrijven met een betaald abonnement. Zoek in SQL Editor eerst de UUID:
   ```sql
   select id, name from public.companies order by name;
   ```
   Activeer het gecontroleerde bedrijf:
   ```sql
   insert into public.portal_company_access(company_id, enabled)
   values ('HIER-DE-BEDRIJFS-UUID', true)
   on conflict(company_id) do update set enabled = excluded.enabled;
   ```
   Uitschakelen bij beëindiging:
   ```sql
   update public.portal_company_access set enabled = false
   where company_id = 'HIER-DE-BEDRIJFS-UUID';
   ```
   Betalingsverwerking is nog niet automatisch gekoppeld; alleen Optivio/databasebeheer activeert de portal.
6. Laat de klant een eigen account aanmaken in /klanten/ en het e-mailadres bevestigen. Log als eigenaar/admin in op /bedrijf/ en koppel het bevestigde e-mailadres aan het juiste bedrijf.

## Synchronisatie

- Een aanvraag vanuit de klantapp komt binnen in de bestaande tabel `company_tasks` met workflowstatus `incoming`. Een bedrijf bevestigt en plant de klus in het dashboard. Het is geen directe boeking van een definitief tijdslot.
- Bestaande klussen moeten bewust in /bedrijf/ aan de juiste klant worden toegewezen. Alleen expliciet gekoppelde klussen zijn zichtbaar voor de klant. De klant krijgt geen interne notities, uren of toewijzingen te zien.
- Verzonden offertes/facturen verschijnen automatisch voor het goedgekeurde account met hetzelfde bevestigde e-mailadres. Controleer het adres vóór het versturen. Concepten worden nooit weergegeven. Offerteacceptatie wijzigt de bestaande documentstatus.
- De klantapp ververst bij openen, terugkeren naar de app en elke minuut als de app zichtbaar is. Geen automatische pushnotificaties.
- Bedrijfslogo, primaire kleur en welkomstbericht komen uit company_settings. De iOS/Android-installatienaam en iconen zijn in deze versie generiek per app.
- De service worker slaat uitsluitend openbare applicatiebestanden lokaal op; inloggen en klantgegevens ophalen vereisen een verbinding.

## Productietest vóór gebruik met echte gegevens

Maak twee testbedrijven aan met één beheerder en klant per bedrijf. Bevestig de testaccounts en controleer als elke klant:
- Ongekoppeld account heeft geen portaaldata.
- Klant A kan geen bedrijf B selecteren of via een handmatige RPC-aanroep opvragen.
- Klant A kan geen klus van klant B in hetzelfde bedrijf lezen of wijzigen.
- Concepten, voorraad, interne notities en data van andere e-mailadressen zijn niet via het portaal beschikbaar.
- Verkeerde of verlopen offerte, factuur of een andere klant zijn niet te accepteren.
- Een aanvraag wordt zichtbaar in het juiste dashboard en planning/status verschijnen bij de klant.
- Intrekken van klanttoegang en uitschakelen van een bedrijf blokkeren nieuwe RPC-aanroepen.
- Controleer de bestaande RLS-policies ook rechtstreeks met een ongekoppeld klantaccount. Een portaal-RPC is geen vervanging voor correcte RLS op andere tabellen.
- Installeer op een echte iPhone en Android en test opnieuw inloggen en uitloggen.
