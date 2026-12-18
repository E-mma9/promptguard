@allowed(['polandcentral','belgiumcentral','norwayeast','switzerlandnorth','germanywestcentral'])
param location string = 'belgiumcentral'
resource plan 'Microsoft.Web/serverfarms@2023-12-01' = {
  name: 'pg-lab-free'
  location: location
  kind: 'linux'
  sku: {
    name: 'F1'
    tier: 'Free'
  }
  properties: {
    reserved: true
  }
}
resource site 'Microsoft.Web/sites@2023-12-01' = {
  name: 'pg-lab-441c5722'
  location: location
  kind: 'app,linux'
  properties: {
    serverFarmId: plan.id
    httpsOnly: true
    siteConfig: {
      linuxFxVersion: 'NODE|22-lts'
      appCommandLine: 'node /home/site/wwwroot/lab/server.cjs'
      ftpsState: 'Disabled'
      minTlsVersion: '1.2'
      alwaysOn: false
      appSettings: [
        {
          name: 'SCM_DO_BUILD_DURING_DEPLOYMENT'
          value: 'false'
        }
      ]
    }
  }
}
resource source 'Microsoft.Web/sites/sourcecontrols@2023-12-01' = {
  parent: site
  name: 'web'
  properties: {
    repoUrl: 'https://github.com/E-mma9/promptguard'
    branch: 'edu-lab-01'
    isManualIntegration: true
  }
}
