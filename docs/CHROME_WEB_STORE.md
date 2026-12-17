# Chrome Web Store — nog te doen door de eigenaar

Niets hiervan is uitgevoerd. Er is niet ingediend, niet betaald en geen account aangemaakt.

1. Developer-account: https://chrome.google.com/webstore/devconsole — eenmalig 5 dollar.
2. Privacybeleid op een publieke HTTPS-URL. De tekst staat op `/privacy` van het dashboard. De store eist een bereikbare URL; `https://promptguard.nl/privacy` werkt pas als dat domein live is.
3. Zip de map `extension/` zonder `node_modules`, zonder `*.test.js` en zonder `package-lock.json`.
4. Listingteksten, screenshots en permission-justification staan in `extension/STORE_LISTING.md`.
5. In het privacyformulier “Website content” aanvinken als lokaal verwerkt voor de kernfunctie, en niet als gedeeld. De tekst wordt niet opgeslagen en niet verstuurd.
6. Na goedkeuring de extension-id in de Intune/GPO-sjablonen op de uitrolpagina zetten.
7. Firefox: hetzelfde pakket laadt in Firefox 128+ (`browser_specific_settings.gecko`). Vervang `promptguard@local.dev` door het id van addons.mozilla.org op het moment van publicatie daar.

Iconen 16/32/48/128 staan in `extension/icons/`.
