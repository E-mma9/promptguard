# Ontwerpbeslissingen

Datum: 2026-12-17. Genomen zonder extra vragen, zodat de kernbelofte overeind blijft: prompttekst, bestandstekst en pseudoniem-tabellen verlaten de browser niet. Naar `/api/ingest` gaan alleen tellingen, ernst, tool, bron, actie, tekenaantal, oorsprong (origin) en een anonieme installatie-id.

## 1. Editors en verzendknop

ChatGPT, Claude, Gemini, Copilot, Mistral en Perplexity gebruiken in december 2026 een contenteditable (ProseMirror, Quill of een vergelijkbare surface), niet alleen een textarea. `sites.js` houdt per product selectors bij voor het invoerveld en de verzendknop, plus een generieke fallback (`textarea`, `contenteditable`, `role=textbox`) en een wandeling door open shadow roots (Copilot).

Enter zonder Shift, Ctrl/Cmd+Enter en een klik op de verzendknop lopen door dezelfde controle. De knop wordt herkend aan `data-testid` en aan de toegankelijke naam in het Nederlands en het Engels (Send, Submit, Verzend, Verstuur).

## 2. Gratis versus werkaccount

Er is geen betrouwbare, cookie-vrije API die het abonnement teruggeeft. De variant wordt afgeleid uit de paginakop, niet uit de chat:

| Signaal | Tool-id |
|---|---|
| ChatGPT met workspace-schakelaar of “ChatGPT Enterprise/Team/Business” in nav/header | `chatgpt-work` |
| Claude met team-menu of “Claude Team” / “Enterprise plan” in de kop | `claude-team` |
| Gemini met “Google Workspace” in de kop | `gemini-workspace` |
| Host `m365.cloud.microsoft` of `copilot.cloud.microsoft`, of “Microsoft 365” in de kop | `copilot-m365` |
| Mistral met team-menu of “Le Chat Team” | `mistral-team` |
| Perplexity met org-schakelaar én “Enterprise” in de kop | `perplexity-enterprise` |

Een chatbericht dat het woord “team” bevat telt niet mee. De herkenning is een beste poging en kan achterlopen op een redesign.

## 3. Bestanden

Pdf, docx, xlsx, csv en txt worden lokaal gelezen. Csv en txt als UTF-8. Docx en xlsx via de ZIP-local-headers, alleen de bekende XML-delen, inflate met `DecompressionStream('deflate-raw')`, met een plafond van 8 MB in en 2 MB uit. Pdf via Tj/TJ-operatoren, inclusief FlateDecode-streams.

Lukt extractie niet, dan geldt het bestand als ondoorzichtig document (`bestand`, ernst medium) en volgt waarschuwen of blokkeren volgens beleid. Afbeeldingen worden genegeerd. De bestandsnaam en de tekst gaan niet naar het dashboard.

Bij waarschuwen of blokkeren wordt de drop/change in de capture-fase tegengehouden. Is het bestand schoon, of kiest de gebruiker “Toch versturen”, dan wordt het bestand opnieuw op het invoerveld gezet. Bestanden kunnen niet lokaal geanonimiseerd worden; die knop ontbreekt bij uploads.

## 4. Pseudoniemen

De knop heet “Anonimiseer en verstuur”. Waarden worden vervangen door stabiele tokens zoals `[BSN-1]`, niet door verzonnen maar checksum-geldige nummers. Een geldig nep-BSN zou opnieuw gedetecteerd worden en op een echt nummer lijken.

Dezelfde waarde in hetzelfde document (tool + pad) krijgt hetzelfde token. De tabel staat alleen in het geïsoleerde content-script, niet in `sessionStorage` van de pagina: die opslag kan de AI-site zelf uitlezen. Heuristieken zonder één waarde (loonstrook, contract, zorg, broncode) blijven staan; de banner dekt ze nog wel.

## 5. Beleid en eigen regels

Prioriteit, hoog naar laag: managed storage (`toolPolicy`, `customRules`) → beleid van het dashboard (`GET /api/policy`) → de lokale modus.

Modus per tool: `inherit`, `monitor`, `warn`, `block`, `off`. `off` scant die tool niet en stuurt niets. Uploads: `inherit` (volgt de modus), `allow`, `warn`, `block`.

Eigen regels zijn een woordenlijst (4–80 tekens, maximaal 50 woorden) of een regex van maximaal 200 tekens. Geneste quantifiers en backreferences worden geweigerd. Een treffer telt als `r_` + hex, nooit als de gevonden tekst. Het patroon is configuratie en gaat wel naar de extensie, niet mee in een detectie-event.

## 6. Detectie

E-mail en Nederlands telefoonnummer zijn medium, zodat ze bij de standaarddrempel een banner geven. Een telefoonnummer mag niet vastplakken aan een letter, anders wordt de cijferstaart van een IBAN een telefoonnummer.

Namen alleen na een expliciet label (`Naam:`, `Patiënt:`, `dhr.`, …). Een losse “De Vries” in een zin is geen treffer. Geboortedatum alleen naast een cue (`geboortedatum`, `geboren op`, …) en alleen als de datum echt bestaat.

Een scan kijkt naar de eerste 80.000 tekens. De mediaan op een steekproef van ongeveer 12.000 tekens blijft onder 10 ms.

## 7. Beveiliging van het dashboard

- API-key rotatie laat de vorige key 24 uur geldig, daarna niet.
- Cookie-mutaties (beleid, key-rotatie) eisen dezelfde origin.
- Ingest weigert events met verboden velden (`text`, `prompt`, `content`, …) of een string langer dan 300 tekens, en telt alleen bekende types plus `r_`-ids.
- Security headers gelden op alle routes, niet alleen `/dashboard`.
- Detection-metadata wordt standaard 12 maanden bewaard (`retentionDays`, 30–3650). `/api/cron/cleanup` met `CRON_SECRET`, plus een uurlijkse sweep vanuit ingest voor een stack zonder scheduler. Auditregels 24 maanden.
- Multi-tenant queries blijven gefilterd op `orgId` van de sessie of de API-key. Een client mag geen org-id meesturen.

## 8. Wat bewust niet is gedaan

Geen Chrome Web Store-inzending, geen domein, geen betaalde pentest, geen SSO, geen BV, geen outreach. Zie CHANGELOG en de eindrapportage.
