# Optivio Control – Super Admin

- App: https://opti-vio.online/beheer/
- Bedrijfsapp: https://opti-vio.online/bedrijf/
- Wachtwoord instellen: https://opti-vio.online/bedrijf/uitnodiging.html

Gebruik het bestaande geverifieerde Optivio-beheerdersaccount van het bedrijfsproject. De nieuwe app heeft een aparte browsersessie en een eigen PWA-icoon. Het bestaande dashboard en het afzonderlijke Supabase super-admin-project zijn niet gewijzigd.

## Onboarding
1. Voeg een bedrijf toe. Het begint met status **Nog instellen**, zonder automatisch actieve omzet.
2. Open het bedrijf en voeg bij **Gebruikers** een eigenaar toe. Een bestaand bevestigd account wordt gekoppeld; een nieuw adres krijgt via Supabase Auth een uitnodigingsmail. Een onbevestigde gewone registratie moet eerst bevestigd worden. De laatste eigenaar kan niet verwijderd of gedegradeerd worden. Intrekken verwijdert alleen het lidmaatschap.
3. De eigenaar stelt via de uitnodigingslink een wachtwoord in en logt daarna in bij Optivio Bouw. De rollen eigenaar en beheerder kunnen de nieuwe Bouw-app gebruiken. De medewerkerrol gebruikt alleen bestaande dashboardrechten.
4. Stel maandprijs, eenmalige prijs, proefperiode/status en factuurdatum in.
5. Stel functies en huisstijl in. De Bouw-app gebruikt de nieuwe huisstijl alleen als **Aangepaste huisstijl in Bouw toepassen** expliciet is ingeschakeld. Schermfuncties verbergen onderdelen in de UI; ze zijn geen extra database-autorisatie.
6. Registreer daadwerkelijk ontvangen betalingen handmatig. Correcties blijven zichtbaar. Er wordt geen geld afgeschreven, er is geen bankkoppeling of automatische incasso en abonnementen blokkeren momenteel geen toegang. Omzet is de som van administratief actieve maandprijzen (exclusief btw), geen garantie op ontvangsten.

## Uitnodigingen
De Edge Function gebruikt Supabase Auth inviteUserByEmail met redirect naar `https://opti-vio.online/bedrijf/uitnodiging.html`. Voeg deze exacte URL zo nodig toe in Authentication > URL Configuration > Redirect URLs. Controleer vóór de eerste externe klant de SMTP/uitnodigingslimieten en of de mail aankomt. De ingebouwde maildienst kan externe adressen beperken; gebruik indien nodig een geautoriseerde zakelijke SMTP-provider. Er is geen echte mail naar een klant verstuurd tijdens de implementatie.

## Beveiliging
De Edge Function valideert de Auth-sessie server-side, gebruikt uitsluitend service credentials op de server, en roept een service-role-only RPC aan die de geverifieerde platformbeheerder controleert. De beheerdata zit in een niet-publieke RLS-schema zonder toegangsbeleid voor gewone gebruikers. De app leest geen Gmail-berichten of factuurinhoud; het toont alleen verbinding- en documentaantallen. De oude beveiligingswaarschuwingen van Supabase zijn niet aangepast. Zet vóór commerciële inzet 2FA en wachtwoordbeveiliging aan; controleer de toegangsrechten van de bestaande legacy-functies. Test de eerste echte uitnodiging en de geïnstalleerde PWA op mobiel.

## Tests
`tests/control-rls.sql` test tijdelijk aangemaakte gegevens met rollback: toegang, bedrijven, huisstijl, laatste eigenaar, betaling, duplicaat en correctie.
`tests/control-smoke.cjs` test de gebruikersinterface met een lokale mockbackend en een geïnstalleerde Chromium-binary.

## Control versie 2
- **Leads** (desktopmenu / mobiel Meer): contactpersoon, contactgegevens, fase, opvolgdatum en notities. Alleen platformbeheerders hebben toegang via RLS.
- Elk bedrijfsdetail bevat een onboardingchecklist op basis van werkelijke registratiegegevens. De bestaande uitnodigingsflow blijft behouden.
- **Abonnementen → Factuurplanning**: berekent open factuurdata uit de actieve abonnementen. Maak vervallen concepten in één keer aan; duplicaten op bedrijf en factuurdatum worden door de database geweigerd. Afhandelen schuift de bestaande factuurdatum met één kalendermaand door indien het actieve abonnement nog op dezelfde factuurdatum staat. Dat is een interne administratiehandeling, geen factuur, betaalverzoek, incasso of ontvangst. Een echte betaalprovider/boekhoudkoppeling ontbreekt nog.
- Migraties `20261228002624_optivio_worklog_leads_billing.sql` en `20261228003413_optivio_bill_date_advance.sql` zijn toegepast op het bestaande Bouw/Control-project.
- `tests/upgrade-rls.sql` test met tijdelijke records en rollback: bedrijfsisolatie, platformrechten, conceptafhandeling en volgende factuurdatum.

## Control 3
- Bedrijf aanmaken + optioneel direct eigenaar uitnodigen, alleen na expliciete bevestiging. Abonnement blijft administratief ongeactiveerd tot afgesproken.
- Gebruikers → Teammedewerker uitnodigen: afzonderlijke beperkte access-record, geen algemene bedrijfsrol. Intrekken blokkeert toegang direct. Alleen platformbeheerder kan teamtoegang aanmaken; de eigenaar/admin wijst klussen toe in Bouw.
- Support: klantvragen, status en antwoorden; privé per bedrijf, platformbeheerder kan reageren. Leadagenda volgt automatisch geregistreerde opvolgdata; omzetdoelcalculator is indicatief en heeft geen financiële werking.
- Dagelijkse factuurconcepten worden automatisch voorbereid door cron, maximaal één record per bedrijf en factuurdatum. Geen incasso of verzending. Afhandelen verschuift de factuurdatum zoals in versie 2.
- Gmail-status gebruikt de bestaande providernaam google (en legacy gmail). De opt-in import werkt met een geopende Bouw-app. De serverplanning is vanwege te ruime netwerkrechten uitgeschakeld; de net-extensie is ongedaan gemaakt. Er is geen voorbeeld- of klantmail gelezen tijdens deze release.
- SQL-test `tests/automation-rls.sql` controleert beperkte teamtoegang, gescheiden financiën, eigen werkregistratie, toewijzingssync, intrekking, support, akkoordvergrendeling, eenmalig mailtoken en idempotente factuurplanning in rollback.
