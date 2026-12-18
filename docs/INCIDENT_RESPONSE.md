# Incident response

PromptGuard is een detectie-assistent, geen garantie dat elke gevoelige invoer wordt tegengehouden. Dat staat in de algemene voorwaarden en in de concept-verwerkersovereenkomst.

## Eerste uren
1. Bevestig wat er mis is (extensie, ingest, dashboard) en zet de kapotte functie uit. Per tool kan dat via Beleid → modus `off`, of globaal via managed `enabled=false`.
2. Mail de klant zelf, niet pas als zij bellen. Feiten, wat er direct is gedaan, of er persoonsgegevens bij betrokken zijn, en de vervolgstap.
3. Gaat het om een datalek van persoonsgegevens, dan meldt de verwerkingsverantwoordelijke bij de Autoriteit Persoonsgegevens. De verwerker meldt aan de klant. Het dashboard bevat geen prompttekst; beschrijf precies welke metadata wel in de database stond.
4. Stuur daarna een kort verslag: oorzaak, impact, fix, wat de klant nog moet doen (bijvoorbeeld een API-key roteren).

## Melding van een kwetsbaarheid
security@promptguard.nl, of de pagina `/security`. Ontvangstbevestiging binnen 5 werkdagen. Geen juridische stappen als de melder geen data meeneemt, de dienst niet platlegt en de melding vertrouwelijk houdt tot er een fix is. `/.well-known/security.txt` wijst naar hetzelfde beleid.

## Sjabloon
Onderwerp: PromptGuard — melding [korte omschrijving]

Wat er is gebeurd: [feiten]
Wat wij direct hebben gedaan: [actie]
Persoonsgegevens betrokken: [ja/nee, en welke metadata]
Wat wij nu doen: [vervolg en wanneer de klant weer iets hoort]
