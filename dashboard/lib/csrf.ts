import { NextRequest } from 'next/server';

// Cookie-authenticated mutations must come from the dashboard origin.
// Browser POSTs always send Origin. A missing Origin is allowed only when
// the browser itself says the request is same-origin or not a navigation
// from another site (curl, the extension — which does not call these routes).
export function isSameOrigin(req: NextRequest): boolean {
  const host = req.headers.get('host');
  if (!host) return false;
  const fetchSite = req.headers.get('sec-fetch-site');
  if (fetchSite && fetchSite !== 'same-origin' && fetchSite !== 'none') return false;
  const origin = req.headers.get('origin');
  if (!origin) return true;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}
