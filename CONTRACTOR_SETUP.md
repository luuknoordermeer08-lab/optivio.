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
