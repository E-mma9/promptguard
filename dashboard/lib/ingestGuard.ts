// Reject an ingest event that carries anything other than metadata.
// Walks nested objects so a prompt cannot hide under an extra key.
// The matched text is never copied into the audit log; callers only learn
// that the event was refused.

const FORBIDDEN_KEYS = new Set([
  'text', 'prompt', 'content', 'snippet', 'message', 'file', 'filename', 'raw',
  'value', 'matches', 'match', 'pseudonym', 'body', 'document', 'name',
]);

const ALLOWED_KEYS = new Set([
  'installid', 'tool', 'source', 'team', 'counts', 'severitycounts', 'total',
  'highest', 'charactercount', 'action', 'detectedat', 'detectorversion', 'url',
]);

const MAX_STRING = 300;

export function eventCarriesPrompt(event: unknown): boolean {
  if (!event || typeof event !== 'object') return true;
  for (const key of Object.keys(event as object)) {
    if (!ALLOWED_KEYS.has(key.toLowerCase())) return true;
  }
  return walk(event, 0);
}

function walk(value: unknown, depth: number): boolean {
  if (depth > 6) return true;
  if (typeof value === 'string') return value.length > MAX_STRING;
  if (!value || typeof value !== 'object') return false;
  if (Array.isArray(value)) return value.some((item) => walk(item, depth + 1));
  for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
    if (FORBIDDEN_KEYS.has(key.toLowerCase())) return true;
    if (walk(child, depth + 1)) return true;
  }
  return false;
}
