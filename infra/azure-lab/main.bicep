targetScope = 'subscription'
param location string = 'northeurope'
resource lab 'Microsoft.Resources/resourceGroups@2022-09-01' = {
  name: 'rg-promptguard-lab'
  location: location
}
module web 'web.bicep' = {
  scope: lab
  name: 'promptguard-lab'
}
