# Changelog

## 0.2.0 — 2026-12-17

### Extensie
- Composer-hooks voor contenteditable/ProseMirror en de verzendknop, naast plakken en Enter. Open shadow roots worden meegenomen.
- Varianten voor team/enterprise/workspace, afgeleid uit de paginakop.
- Lokale scan van pdf, docx, xlsx, csv en txt. Mislukte extractie waarschuwt of blokkeert als document.
- Knop “Anonimiseer en verstuur” met stabiele tokens per gesprek. De tabel staat in het content-script, niet in de sessionStorage van de pagina.
- Ingest weigert onbekende velden en geneste prompt-achtige sleutels. Ze worden niet gelogd.
- Beleid per tool en eigen regels, gesynchroniseerd vanaf het dashboard en overrulebaar via managed storage.
- Namen, e-mail, telefoon en geboortedatum. Telefoon-false-positive op de cijferstaart van een IBAN dichtgezet.
- Payload-allowlist in de content script én de service worker.

### Dashboard
- Pagina Beleid, `GET/PUT /api/policy`.
- Bewaartermijn, standaard 12 maanden, plus cron-route.
- API-key blijft 24 uur geldig na rotatie.
- Zelfde-origin-controle op beleids- en rotatie-requests.
- Ingest weigert velden die prompttekst zouden kunnen zijn.

### Test en winkel
- Meer unittests, inclusief gewone Nederlandse tekst en een 10 ms-budget.
- Playwright-e2e tegen de Docker-stack en lokale nabootsingen van de AI-sites.
- GitHub Actions voor unit en e2e.
- Store-tekst, privacyverklaring, `security.txt` en een responsible-disclosure-passage bijgewerkt. Geen inzending.

## 0.1.0

Eerste prototype: lokale detector, warn/block/monitor, ingest van tellingen, dashboard, Intune/GPO/Jamf-sjablonen.
