// Shared contract for per-tool policy and custom rules.
// The extension reports rule hits as counts keyed by publicId (r_ + hex).
// Matched text never travels with that id.

export const TOOL_IDS = [
  'chatgpt', 'chatgpt-work',
  'claude', 'claude-team',
  'gemini', 'gemini-workspace',
  'copilot', 'copilot-m365',
  'mistral', 'mistral-team',
  'perplexity', 'perplexity-enterprise',
  'you',
] as const;

export const TOOL_POLICY_LABELS: Record<string, string> = {
  chatgpt: 'ChatGPT (gratis / Plus)',
  'chatgpt-work': 'ChatGPT Team / Enterprise',
  claude: 'Claude',
  'claude-team': 'Claude Team',
  gemini: 'Gemini',
  'gemini-workspace': 'Gemini voor Workspace',
  copilot: 'Copilot (consument)',
  'copilot-m365': 'Microsoft 365 Copilot',
  mistral: 'Mistral',
  'mistral-team': 'Mistral Team',
  perplexity: 'Perplexity',
  'perplexity-enterprise': 'Perplexity Enterprise',
  you: 'You.com',
};

export const MODES = ['inherit', 'monitor', 'warn', 'block', 'off'] as const;
export const UPLOADS = ['inherit', 'allow', 'warn', 'block'] as const;
export const SEVERITIES = ['high', 'medium', 'low'] as const;

export type ToolPolicyInput = { tool: string; mode: string; uploads: string };
export type RuleInput = {
  id?: string;
  name: string;
  kind: 'regex' | 'wordlist';
  pattern: string;
  severity: 'high' | 'medium' | 'low';
  enabled: boolean;
};

const TOOL_SET = new Set<string>(TOOL_IDS);
const MODE_SET = new Set<string>(MODES);
const UPLOAD_SET = new Set<string>(UPLOADS);
const SEV_SET = new Set<string>(SEVERITIES);

export function dangerousRegex(source: string): boolean {
  const src = source.trim();
  if (src.length < 2 || src.length > 200) return true;
  if (/\\[1-9]/.test(src)) return true;
  if (/(?:[*+]|\{\d+,?\d*\})\s*(?:[*+]|\{\d+)/.test(src)) return true;
  if (/\([^)]*[+*][^)]*\)\s*[+*{]/.test(src)) return true;
  try {
    // Compile once. A throw means the pattern is not a valid RegExp.
    RegExp(src);
    return false;
  } catch {
    return true;
  }
}

export type PolicyDraft = {
  retentionDays: number;
  tools: ToolPolicyInput[];
  rules: RuleInput[];
};

export function parsePolicyBody(body: unknown, currentRetention: number): { ok: true; value: PolicyDraft } | { ok: false; error: string } {
  if (!body || typeof body !== 'object') return { ok: false, error: 'Ongeldige invoer' };
  const src = body as { retentionDays?: unknown; tools?: unknown; rules?: unknown };

  let retentionDays = currentRetention;
  if (src.retentionDays !== undefined) {
    const n = Number(src.retentionDays);
    if (!Number.isInteger(n) || n < 30 || n > 3650) {
      return { ok: false, error: 'Bewaartermijn moet tussen 30 en 3650 dagen liggen' };
    }
    retentionDays = n;
  }

  if (!Array.isArray(src.tools)) return { ok: false, error: 'Tools ontbreken' };
  const tools: ToolPolicyInput[] = [];
  const seen = new Set<string>();
  for (const row of src.tools) {
    if (!row || typeof row !== 'object') return { ok: false, error: 'Ongeldige toolregel' };
    const tool = String((row as { tool?: unknown }).tool || '');
    const mode = String((row as { mode?: unknown }).mode || '');
    const uploads = String((row as { uploads?: unknown }).uploads || '');
    if (!TOOL_SET.has(tool)) return { ok: false, error: 'Onbekende tool' };
    if (!MODE_SET.has(mode) || !UPLOAD_SET.has(uploads)) return { ok: false, error: 'Ongeldige modus' };
    if (seen.has(tool)) return { ok: false, error: 'Dubbele tool' };
    seen.add(tool);
    if (mode === 'inherit' && uploads === 'inherit') continue;
    tools.push({ tool, mode, uploads });
  }

  if (!Array.isArray(src.rules)) return { ok: false, error: 'Regels ontbreken' };
  if (src.rules.length > 20) return { ok: false, error: 'Maximaal 20 eigen regels' };
  const rules: RuleInput[] = [];
  for (const row of src.rules) {
    if (!row || typeof row !== 'object') return { ok: false, error: 'Ongeldige regel' };
    const name = String((row as { name?: unknown }).name || '').trim();
    const kind = String((row as { kind?: unknown }).kind || '');
    const pattern = String((row as { pattern?: unknown }).pattern || '');
    const severity = String((row as { severity?: unknown }).severity || 'medium');
    const idRaw = (row as { id?: unknown }).id;
    const enabled = (row as { enabled?: unknown }).enabled !== false;
    if (name.length < 2 || name.length > 80) return { ok: false, error: 'Regelnaam moet 2–80 tekens zijn' };
    if (kind !== 'regex' && kind !== 'wordlist') return { ok: false, error: 'Regeltype moet regex of woordenlijst zijn' };
    if (!SEV_SET.has(severity)) return { ok: false, error: 'Ongeldige ernst' };
    if (kind === 'regex') {
      if (dangerousRegex(pattern)) return { ok: false, error: `Regex voor “${name}” is ongeldig of te riskant` };
    } else {
      if (pattern.length > 4000) return { ok: false, error: `Woordenlijst “${name}” is te lang` };
      const words = pattern.split(/[\n,;]+/).map((w) => w.trim()).filter(Boolean);
      if (words.length === 0 || words.length > 50) return { ok: false, error: `Woordenlijst “${name}” moet 1–50 woorden bevatten` };
      if (words.some((w) => w.length < 4 || w.length > 80)) {
        return { ok: false, error: `Elk woord in “${name}” moet 4–80 tekens zijn` };
      }
    }
    let id: string | undefined;
    if (typeof idRaw === 'string' && idRaw.length > 0) {
      if (!/^r_[a-z0-9]{6,24}$/.test(idRaw)) return { ok: false, error: 'Ongeldig regel-id' };
      id = idRaw;
    }
    rules.push({
      id,
      name,
      kind,
      pattern: pattern.trim(),
      severity: severity as RuleInput['severity'],
      enabled,
    });
  }

  return { ok: true, value: { retentionDays, tools, rules } };
}
