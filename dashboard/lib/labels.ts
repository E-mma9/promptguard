// Translation tables for type ids and tool ids → Dutch labels.

export const TYPE_LABELS: Record<string, string> = {
  'bsn': 'BSN',
  'rsin': 'RSIN',
  'kvk': 'KvK-nummer',
  'iban-nl': 'IBAN (NL)',
  'iban': 'IBAN (overig)',
  'btw': 'BTW-nummer',
  'postcode': 'Postcode',
  'phone-nl': 'Telefoonnummer',
  'email': 'E-mailadres',
  'creditcard': 'Creditcardnummer',
  'api-key': 'API-key / token',
  'loonstrook': 'Salarisgegevens',
  'contract': 'Contracttekst',
  'nl-system': 'NL-systeem export',
  'source-code': 'Broncode',
  'zorg': 'Zorgdata',
  'naam': 'Naam',
  'geboortedatum': 'Geboortedatum',
  'bestand': 'Document',
  'digid-bsn': 'DigiD met BSN',
};

export const TYPE_SEVERITY: Record<string, 'high' | 'medium' | 'low'> = {
  'bsn': 'high',
  'rsin': 'high',
  'kvk': 'medium',
  'iban-nl': 'high',
  'iban': 'high',
  'btw': 'medium',
  'postcode': 'low',
  'phone-nl': 'low',
  'email': 'low',
  'creditcard': 'high',
  'api-key': 'high',
  'loonstrook': 'high',
  'contract': 'medium',
  'nl-system': 'medium',
  'source-code': 'medium',
  'zorg': 'high',
  'naam': 'medium',
  'geboortedatum': 'medium',
  'bestand': 'medium',
  'digid-bsn': 'high',
};

export const TOOL_LABELS: Record<string, string> = {
  chatgpt: 'ChatGPT',
  'chatgpt-work': 'ChatGPT Team/Enterprise',
  claude: 'Claude',
  'claude-team': 'Claude Team',
  gemini: 'Gemini',
  'gemini-workspace': 'Gemini Workspace',
  copilot: 'Copilot',
  'copilot-m365': 'Microsoft 365 Copilot',
  mistral: 'Mistral',
  'mistral-team': 'Mistral Team',
  perplexity: 'Perplexity',
  'perplexity-enterprise': 'Perplexity Enterprise',
  you: 'You.com',
  unknown: 'Onbekend',
};

export const TOOL_VENDORS: Record<string, string> = {
  chatgpt: 'OpenAI',
  'chatgpt-work': 'OpenAI',
  claude: 'Anthropic',
  'claude-team': 'Anthropic',
  gemini: 'Google',
  'gemini-workspace': 'Google',
  copilot: 'Microsoft',
  'copilot-m365': 'Microsoft',
  mistral: 'Mistral AI',
  'mistral-team': 'Mistral AI',
  perplexity: 'Perplexity',
  'perplexity-enterprise': 'Perplexity',
  you: 'You.com',
};

export const SEVERITY_LABELS: Record<string, string> = {
  high: 'Kritiek',
  medium: 'Gevoelig',
  low: 'Laag',
};

export const ACTION_LABELS: Record<string, string> = {
  monitored: 'Geregistreerd',
  warned: 'Waarschuwing getoond',
  blocked: 'Geblokkeerd',
  anonymised: 'Geanonimiseerd verstuurd',
};

export function typeLabel(id: string) {
  if (TYPE_LABELS[id]) return TYPE_LABELS[id];
  if (/^r_[a-z0-9]{6,24}$/.test(id)) return 'Eigen regel';
  return id;
}
export function toolLabel(id: string) {
  return TOOL_LABELS[id] ?? id;
}
export function severityLabel(id: string) {
  return SEVERITY_LABELS[id] ?? id;
}
