import { NextRequest, NextResponse } from 'next/server';
import { purgeExpired } from '@/lib/retention';
import { auditLog } from '@/lib/audit';

// Vercel Cron calls GET. A self-hosted scheduler can call POST. Both require
// CRON_SECRET. When the secret is unset the route stays closed.
async function run(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 16) {
    return NextResponse.json({ error: 'cron disabled' }, { status: 503 });
  }
  if (req.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  const result = await purgeExpired();
  auditLog({ type: 'retention.purge', details: result });
  return NextResponse.json({ ok: true, ...result });
}

export async function GET(req: NextRequest) {
  return run(req);
}

export async function POST(req: NextRequest) {
  return run(req);
}
