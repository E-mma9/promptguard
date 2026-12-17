# Security review (code, 2026-12-17)

Dit is een review van de code in deze repository, geen penetratietest. Issue #14 (betaalde pentest) blijft open tot er een opdracht is. Er is geen productie-URL gescand.

## Auth
- Wachtwoorden: bcrypt cost 12. Signup eist lengte, hoofdletter, kleine letter, cijfer en leesteken.
- Sessie: JWT (HS256, jose), HttpOnly, SameSite=Strict, 8 uur. `Secure` staat uit alleen als `SESSION_COOKIE_SECURE=false` (LAN over HTTP).
- Login: 10 pogingen per 15 minuten per IP, fail-closed als de database eruit ligt.

## Ingest
- Eerst een IP-limiet op mislukte keys, daarna 60 requests per minuut per organisatie.
- Alleen een allowlist van tools, bronnen, acties en datatype-sleutels. Strings langer dan 300 tekens en velden als `text`/`prompt`/`content` worden geweigerd en geaudit.
- De extensie bouwt het event twee keer door een allowlist (content script en service worker) voordat het de wachtrij in gaat.

## CSRF
- Sessiecookie is SameSite=Strict.
- `PUT /api/policy` en `POST /api/settings/regenerate-api-key` eisen daarnaast een origin die gelijk is aan `Host`.

## Headers
- `middleware.ts` zet op alle pagina- en API-routes: `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, CSP, en HSTS in productie. HSTS op een puur HTTP-antwoord negeert de browser.

## Multi-tenant
- Dashboardqueries filteren op `orgId` uit de sessie.
- Ingest en policy hangen het org-id aan de API-key of de sessie. De body mag geen org-id kiezen.
- Eigen regels met een `publicId` van een andere organisatie worden geweigerd.

## API-key
- Rotatie bewaart de vorige key 24 uur (`apiKeyPrevious` + `apiKeyRotatedAt`). Daarna faalt authenticatie. De UI zegt dat ook.

## Restrisico
- Een gestolen API-key kan metadata insturen en de eigen-regel-patronen ophalen. Dat is configuratie, geen prompttekst. Rotatie beperkt het venster.
- CSP staat `'unsafe-inline'` toe omdat Next dat nodig heeft. Geen `'unsafe-eval'` eraf halen zonder de build te controleren; unsafe-eval staat er nog voor de Next-runtime.
- De werk/gratis-herkenning kan de verkeerde variant kiezen. Beleid “uit” op de verkeerde variant zou een gat zijn. Standaard is erven, niet uit.
- Extractie van pdf is onvolledig (geen alle font-encodings). Een gemist bestand wordt als ondoorzichtig document behandeld wanneer de policy waarschuwt of blokkeert, maar een geslaagde extractie die de tekst mist ziet het bestand als schoon. Dat is een bekend false-negative-risico, geen exfiltratie.
