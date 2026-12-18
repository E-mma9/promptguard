# Wat plak je mee?

## Voorstel voor de LinkedIn-post

“Bevestig de IBAN-wijziging per mail.”

Een prima vraag voor AI. Alleen staat er in het gekopieerde stukje uit je klantdossier ook een naam, een BSN en een rekeningnummer.

PromptGuard herkent die gegevens in je browser. Met één klik vervang je ze door tijdelijke aanduidingen voordat je de vraag verstuurt.

De vraag gaat door. De naam blijft hier.

Welke gegevens zou jij in jouw team standaard willen afschermen?

## Publicatie

Gebruik de 4:5-video met de bijbehorende cover in de LinkedIn-feed. De breedbeeldversie is bedoeld voor schermen en de website. Beide video's duren 20 seconden en bevatten een originele stereomix. Alle belangrijke tekst verschijnt in beeld.

Gebruik de banner Plakken voor herkenning, Klik voor de demonstratie en Naam voor een compact voor-en-na-voorbeeld. De hero is beschikbaar in PNG en lossless WebP.

Alt-tekst voor de website — In een AI-chat herkent PromptGuard een naam, BSN en IBAN. Met de knop ‘Anonimiseer en verstuur’ vervangt de extensie de drie waarden door placeholders.

## Productie

De interface is een reconstructie met fictieve gegevens. Het voorbeeld toont een tekstprompt. De lokale verwerking betreft herkenning en vervanging door de extensie. De AI ontvangt de bewerkte prompt.

De SVG’s gebruiken Inter Regular en Bold. Voor een nieuwe render zijn Python 3, Pillow, NumPy, SciPy, librsvg-2, Cairo, Inter en FFmpeg met libx264 nodig. Vanuit `source/` schrijft `bash make.sh` de mix naar `source/Score.wav` en beide video's naar `video/`. `python printkit.py` schrijft de posters naar `visuals/`. De renders overschrijven de gelijknamige exports.

## Ontwerpreferenties

- https://business.linkedin.com/nl/nl/advertise/ads/sponsored-content/video-ads/tips
- https://business.linkedin.com/nl/nl/advertise/ads/sponsored-content/video-ads/specs
- https://linear.app/now/behind-the-latest-design-refresh
- https://github.com/E-mma9/promptguard/pull/15
