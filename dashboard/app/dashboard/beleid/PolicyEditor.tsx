'use client';

import { useState } from 'react';
import { TOOL_IDS, TOOL_POLICY_LABELS } from '@/lib/policy';

type ToolRow = { tool: string; mode: string; uploads: string };
type RuleRow = {
  id?: string;
  name: string;
  kind: 'regex' | 'wordlist';
  pattern: string;
  severity: 'high' | 'medium' | 'low';
  enabled: boolean;
};

const MODES: { value: string; label: string }[] = [
  { value: 'inherit', label: 'Standaard' },
  { value: 'monitor', label: 'Monitor' },
  { value: 'warn', label: 'Waarschuw' },
  { value: 'block', label: 'Blokkeer' },
  { value: 'off', label: 'Uit' },
];

const UPLOADS: { value: string; label: string }[] = [
  { value: 'inherit', label: 'Volg modus' },
  { value: 'allow', label: 'Toestaan' },
  { value: 'warn', label: 'Waarschuw' },
  { value: 'block', label: 'Blokkeer' },
];

export function PolicyEditor({
  canEdit,
  retentionDays,
  tools,
  rules,
}: {
  canEdit: boolean;
  retentionDays: number;
  tools: ToolRow[];
  rules: RuleRow[];
}) {
  const initialTools = TOOL_IDS.map((id) => {
    const found = tools.find((row) => row.tool === id);
    return { tool: id, mode: found?.mode || 'inherit', uploads: found?.uploads || 'inherit' };
  });
  const [rows, setRows] = useState(initialTools);
  const [ruleRows, setRuleRows] = useState<RuleRow[]>(rules);
  const [days, setDays] = useState(retentionDays);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function save() {
    setSaving(true);
    setError(null);
    setStatus(null);
    try {
      const res = await fetch('/api/policy', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ retentionDays: days, tools: rows, rules: ruleRows }),
      });
      const data = await res.json().catch(() => ({})) as { error?: string };
      if (!res.ok) {
        setError(data.error || 'Opslaan mislukt');
        return;
      }
      setStatus('Opgeslagen. Extensies halen dit binnen een minuut op.');
    } catch {
      setError('Netwerkfout');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <section className="pg-card p-6">
        <h2 className="font-semibold text-ink-900">Bewaartermijn</h2>
        <p className="text-sm text-ink-500 mt-1 max-w-xl">
          Detectie-metadata wordt na deze termijn verwijderd. Prompttekst wordt nooit opgeslagen.
        </p>
        <label className="mt-4 block text-sm">
          <span className="text-ink-600">Dagen</span>
          <input
            className="pg-input mt-1 w-32"
            type="number"
            min={30}
            max={3650}
            value={days}
            disabled={!canEdit}
            onChange={(e) => setDays(Number(e.target.value))}
          />
        </label>
      </section>

      <section className="pg-card p-6 overflow-x-auto">
        <h2 className="font-semibold text-ink-900">Per AI-tool</h2>
        <p className="text-sm text-ink-500 mt-1 max-w-2xl">
          Team- en enterprise-varianten worden herkend aan de kop van de pagina (workspace-schakelaar, plannaam), niet aan de chat zelf.
          “Uit” scant die tool niet. Uploads van pdf, docx, xlsx en csv volgen de uploadkolom.
        </p>
        <table className="w-full text-sm mt-4">
          <thead>
            <tr className="text-left text-ink-500">
              <th className="font-medium py-2">Tool</th>
              <th className="font-medium py-2">Modus</th>
              <th className="font-medium py-2">Uploads</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-ink-100">
            {rows.map((row, index) => (
              <tr key={row.tool}>
                <td className="py-2 pr-3">{TOOL_POLICY_LABELS[row.tool] || row.tool}</td>
                <td className="py-2 pr-3">
                  <select
                    className="pg-input"
                    disabled={!canEdit}
                    value={row.mode}
                    onChange={(e) => setRows((prev) => prev.map((item, i) => i === index ? { ...item, mode: e.target.value } : item))}
                  >
                    {MODES.map((opt) => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
                  </select>
                </td>
                <td className="py-2">
                  <select
                    className="pg-input"
                    disabled={!canEdit}
                    value={row.uploads}
                    onChange={(e) => setRows((prev) => prev.map((item, i) => i === index ? { ...item, uploads: e.target.value } : item))}
                  >
                    {UPLOADS.map((opt) => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
                  </select>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="pg-card p-6 space-y-4">
        <div>
          <h2 className="font-semibold text-ink-900">Eigen regels</h2>
          <p className="text-sm text-ink-500 mt-1 max-w-2xl">
            Een woordenlijst (één woord per regel, minimaal 4 tekens) of een regex. De extensie telt treffers.
            De gevonden tekst en de regex zelf gaan niet mee in een detectie-event.
          </p>
        </div>
        {ruleRows.map((rule, index) => (
          <div key={rule.id || index} className="rounded-lg ring-1 ring-ink-200 p-4 space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
              <label className="text-sm md:col-span-2">
                <span className="text-ink-600">Naam</span>
                <input
                  className="pg-input mt-1 w-full"
                  value={rule.name}
                  disabled={!canEdit}
                  onChange={(e) => setRuleRows((prev) => prev.map((item, i) => i === index ? { ...item, name: e.target.value } : item))}
                />
              </label>
              <label className="text-sm">
                <span className="text-ink-600">Type</span>
                <select
                  className="pg-input mt-1 w-full"
                  disabled={!canEdit}
                  value={rule.kind}
                  onChange={(e) => setRuleRows((prev) => prev.map((item, i) => i === index ? { ...item, kind: e.target.value as RuleRow['kind'] } : item))}
                >
                  <option value="wordlist">Woordenlijst</option>
                  <option value="regex">Regex</option>
                </select>
              </label>
              <label className="text-sm">
                <span className="text-ink-600">Ernst</span>
                <select
                  className="pg-input mt-1 w-full"
                  disabled={!canEdit}
                  value={rule.severity}
                  onChange={(e) => setRuleRows((prev) => prev.map((item, i) => i === index ? { ...item, severity: e.target.value as RuleRow['severity'] } : item))}
                >
                  <option value="high">Kritiek</option>
                  <option value="medium">Gevoelig</option>
                  <option value="low">Laag</option>
                </select>
              </label>
            </div>
            <label className="text-sm block">
              <span className="text-ink-600">{rule.kind === 'regex' ? 'Patroon' : 'Woorden'}</span>
              <textarea
                className="pg-input mt-1 w-full font-mono text-xs"
                rows={3}
                disabled={!canEdit}
                value={rule.pattern}
                onChange={(e) => setRuleRows((prev) => prev.map((item, i) => i === index ? { ...item, pattern: e.target.value } : item))}
              />
            </label>
            <div className="flex items-center justify-between">
              <label className="text-sm flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={rule.enabled}
                  disabled={!canEdit}
                  onChange={(e) => setRuleRows((prev) => prev.map((item, i) => i === index ? { ...item, enabled: e.target.checked } : item))}
                />
                Actief
              </label>
              {canEdit && (
                <button
                  type="button"
                  className="text-xs font-semibold text-red-700"
                  onClick={() => setRuleRows((prev) => prev.filter((_, i) => i !== index))}
                >
                  Verwijderen
                </button>
              )}
            </div>
          </div>
        ))}
        {canEdit && (
          <button
            type="button"
            className="pg-button-secondary"
            onClick={() => setRuleRows((prev) => [...prev, { name: 'Nieuwe regel', kind: 'wordlist', pattern: '', severity: 'medium', enabled: true }])}
          >
            Regel toevoegen
          </button>
        )}
      </section>

      {canEdit && (
        <div className="flex items-center gap-4">
          <button type="button" className="pg-button-primary" disabled={saving} onClick={save}>
            {saving ? 'Opslaan…' : 'Beleid opslaan'}
          </button>
          {status && <span className="text-sm text-emerald-700">{status}</span>}
          {error && <span className="text-sm text-red-700">{error}</span>}
        </div>
      )}
      {!canEdit && <p className="text-sm text-ink-500">Alleen een beheerder kan het beleid wijzigen.</p>}
    </div>
  );
}
