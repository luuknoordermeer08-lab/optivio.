# Optivio Bouw – aannemersapp

Open https://opti-vio.online/bedrijf/. Het bestaande dashboard en het klantportaal blijven werken. Bedrijfsapp en klantenapp gebruiken hetzelfde Supabase-project. Installeer op het beginscherm via Safari of Chrome. Versie 3 behandelt navigaties en appbestanden met een netwerk-eerst strategie, omzeilt de gewone HTTP-cache en meldt updates bij activatie. Bij een oude installatie kan de gebruiker de app sluiten en heropenen of de nieuwe link https://opti-vio.online/bedrijf/index.html?v=3 gebruiken.

## Aannemersapp
- Projecten aanmaken, locatie, opdrachtgever, aanneemsom en begrote uren registreren.
- Planning en workflowstatus wijzigen; klantaanvragen komen binnen als nieuwe aanvragen.
- Materialen, voorraad, minimum en prijzen registreren.
- Eigen offertes/facturen als concept opstellen en na controle via de bestaande Gmail-verzendfunctie versturen.
- Het klantenportaal en het koppelen van klantaccounts zijn uit de aannemersapp verwijderd. De aparte klantenapp en bestaande gegevens blijven intact.
- Ontvangen documenten aan projecten koppelen. Alleen verwerkte inkoopfacturen in EUR worden als gemaakte inkoopkosten getoond, inclusief btw. Dit is geen volledige projectwinstberekening.

## Gmail
Koppel het bedrijfsaccount via Mail & documenten. Bij Hartman bestond al een Gmail-verbinding. De functie controleert het ingelogde account en owner/admin-lidmaatschap. OAuth-tokens blijven versleuteld op de server. De huidige Gmail-toestemming bevat ook verzenden voor de bestaande verkoopdocumentenfunctie; de mailimport gebruikt geen verzendactie.

Klik Mail uitlezen om maximaal tien recente, relevante berichten op te halen (zoekperiode 90 dagen; Meer ophalen gebruikt paginering). De import probeert e-mailtekst, HTML-mail en tekst-PDF's te lezen. Maximaal vier PDF's per bericht, 4 MB en 20 pagina's per PDF. Gescande, beveiligde, te grote of onleesbare bijlagen blijven ter handmatige controle staan als hun type herkenbaar is. Er wordt geen OCR uitgevoerd en geen mailinhoud aan een externe AI-service doorgestuurd. De brontekst wordt beperkt opgeslagen; de PDF zelf blijft in Gmail. Offerteaanvragen in de mail kunnen als nieuwe aanvraag verschijnen. De tool leest mail alleen op verzoek, niet automatisch op een achtergrondplanning. Duplicaten worden per bericht en bijlage geblokkeerd; oude importregels zonder sleutel blijven intact. Er wordt niets automatisch geboekt of betaald.

Klik op een herkend document, controleer leverancier, nummer, bedragen, btw, datum en optioneel project. Markeer verwerkt wanneer de gegevens kloppen.

## Tests
- `node tests/document-extraction.mjs`: synthetische Nederlandse / Engelse bedragen, datums, offerteherkenning en PDF-scanfallback.
- `tests/contractor-rls.sql`: test met tijdelijke records en gecontroleerde rollback. Verifieert project- en documentrechten en afscherming tussen bedrijven.
- Live Gmail met echte berichten moet door de bevoegde gebruiker in de app worden getest. Tekstherkenning kan fouten maken; controleer altijd het originele document.

## Bouw versie 5
- Nieuwe module **Meer → Uren & werkbonnen** (op desktop direct in het menu). Kies een bestaand project; registreer uren per medewerker of een digitale werkbon. Afdrukken/PDF via de browser en CSV-export van de laatste 500 registraties.
- Gegevens staan in `public.optivio_worklog`; RLS staat uitsluitend bestaande eigenaar-/beheerderaccounts van het geselecteerde bedrijf toe. De medewerkernaam is een registratieveld; de bestaande medewerkerrol heeft nog geen zelfstandige Bouw-login.
- Werkbonnen zijn interne werkregistraties, geen digitaal ondertekende klantverklaringen.
- De interactieve publieke demo op `/demo/` gebruikt uitsluitend fictieve gegevens in browsergeheugen. Er zijn geen externe API-aanroepen of echte e-mails.
- De bestaande Gmail- en documentcontrole blijft ongewijzigd. De parser-fixturetest slaagt; test OAuth, live import en de ontvangst van een echte uitnodigingsmail met een geautoriseerd testaccount vóór klantoplevering.

## Bouw 6, Automatisch en Team
- **Automatisch** berekent actielijsten zodra projecten/documenten veranderen: aanvraag → offertevoorstel; afgerond → factuurvoorstel. Bestaande gekoppelde concepten worden niet opnieuw voorgesteld; de unieke index voorkomt dubbel koppelen. Alleen na controle opslaan en daarna expliciet versturen. Als een akkoordofferte is gekoppeld, worden de regels gekopieerd als factuurvoorstel. Onbekende prijzen worden niet verzonnen.
- **Automatische Gmail-import**: een eigenaar/beheerder koppelt Gmail en zet in Automatisch de import aan. De geopende app claimt maximaal één poging per uur per bedrijf, met controle van de bestaande gebruikerssessie. Geen import zonder opt-in, geen verzending, geen versturen van mailinhoud naar externe AI. Max. 10 recente relevante berichten per poging; voor oudere berichten gebruik handmatige import/paginering. De geplande serverimport is na een netwerkrechtencontrole bewust uitgeschakeld, inclusief de nieuwe pg_net-extensie. Werkelijke Gmail OAuth en live berichten moeten nog met een geautoriseerd testaccount gecontroleerd worden.
- **Slimme assistent** beantwoordt beperkte onderwerpen lokaal uit de opgehaalde dashboardgegevens (max. 300 projecten/200 documenten/500 bedrijfsregels/500 urenregistraties). Geen generatieve AI-provider aangesloten. Automatische opvolgacties bereiden een mailconcept voor; de gebruiker controleert en verstuurt zelf.
- Projecttools: berekening van bekende netto inkoop en arbeidskosten; stel interne uurkost en gewenste verkoopmarge eenmaal zelf in. Kosten met onbekende btw-grondslag of niet-EUR worden niet opgeteld. CSV is een boekhoudexport, geen directe Exact/Moneybird-koppeling.
- Projectfoto's staan in een afgeschermde Storage-bucket; alleen eigenaar/admin, maximaal 5 MB per JPEG/PNG/WebP. Foto's openen via kort geldige links. Houd geen onnodige persoonsgegevens op foto's.
- Team-app `/team/` is een afzonderlijke toegang zonder company_members-rol. De platformbeheerder nodigt een medewerker uit bij Gebruikers; bedrijfsbeheerder koppelt de medewerker aan projecten in Projecttools. De team-app toont alleen toegewezen projecten en eigen uren/werkbonnen. Bestaande leden krijgen niet automatisch nieuwe rechten. Uitnodiging en wachtwoordinstelling gebruiken de bestaande allowlisted URL; daarna kiest de medewerker Team.
- Afgeronde werkbon kan ter plekke een naam en expliciete akkoordverklaring krijgen. De database vergelijkt het getoonde snapshot en vergrendelt de werkbon; het betreft geen onafhankelijk geverifieerde digitale handtekening of bewijs van de identiteit van de klant.
- Supportvragen verschijnen privé in Control, antwoord verschijnt in Bouw. Er wordt geen e-mail verstuurd.
- Outlook synchronisatie en rechtstreekse boekhoudkoppeling vereisen nog eigen OAuth-appregistraties en autorisatie. Geen voorbeeldgegevens of testaccounts in productie achtergelaten.
