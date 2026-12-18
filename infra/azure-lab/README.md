# PromptGuard onderwijslab

De resourcegroep rg-promptguard-lab staat in North Europe. De Linux F1-app en het plan draaien in Belgium Central. De locatie van de groep is onafhankelijk van de locatie van de app. De bron is de openbare GitHub-branch edu-lab-01, map lab. Externe Git-synchronisatie is handmatig. Een push start dus geen automatische uitrol.

De publieke testpagina gebruikt fictieve gegevens. Er is geen AI-koppeling of registratieformulier. De webserver levert alleen statische labbestanden. Gebruik geen echte persoonsgegevens. De productieomgeving en DNS staan hier los van.

## Valideren en uitrollen

Controleer eerst het actieve Azure-abonnement met az account show. Voer vanuit de hoofdmap uit.

```bash
az deployment sub what-if --name promptguard-lab --location northeurope --template-file infra/main.bicep
az deployment sub create --name promptguard-lab --location northeurope --template-file infra/main.bicep
```

Gebruik bij een bestaande resourcegroep desgewenst alleen de webmodule.

```bash
az deployment group what-if --resource-group rg-promptguard-lab --template-file infra/web.bicep --parameters location=belgiumcentral
```

## Controleren

Open https://pg-lab-441c5722.azurewebsites.net/ en controleer bij Salaris of drie meldingen verschijnen. Na de simulatie moeten de naam, het BSN en de IBAN vervangen zijn. De eerste start kan enige tijd duren. Het F1-plan heeft geen Always On.
