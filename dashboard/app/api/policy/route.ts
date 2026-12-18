import { NextRequest, NextResponse } from 'next/server';
import { authenticateApiKey, getCurrentUser } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { isSameOrigin } from '@/lib/csrf';
import { parsePolicyBody } from '@/lib/policy';
import { consumeRateLimit } from '@/lib/ratelimit';
import { auditLog } from '@/lib/audit';
import { clientIp } from '@/lib/request';

function corsHeaders(origin: string | null): Record<string, string> {
  const allowed = !!origin && (origin.startsWith('chrome-extension://') || origin.startsWith('moz-extension://'));
  return {
    'Access-Control-Allow-Origin': allowed && origin ? origin : 'null',
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    'Access-Control-Max-Age': '3600',
    Vary: 'Origin',
  };
}

export async function OPTIONS(req: NextRequest) {
  return new NextResponse(null, { status: 204, headers: corsHeaders(req.headers.get('origin')) });
}

function newPublicId(): string {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  return 'r_' + Buffer.from(bytes).toString('hex');
}

async function loadOrg(req: NextRequest) {
  const user = await getCurrentUser();
  if (user) return { org: user.org, user, via: 'session' as const };
  const org = await authenticateApiKey(req.headers.get('authorization'));
  if (org) return { org, user: null, via: 'key' as const };
  return null;
}

export async function GET(req: NextRequest) {
  const auth = await loadOrg(req);
  const headers = corsHeaders(req.headers.get('origin'));
  if (!auth) return NextResponse.json({ error: 'unauthorized' }, { status: 401, headers });

  const rl = await consumeRateLimit(`policy:${auth.org.id}`, 60, 60_000);
  if (!rl.allowed) return NextResponse.json({ error: 'rate limit exceeded' }, { status: 429, headers });

  const [tools, rules] = await Promise.all([
    prisma.toolPolicy.findMany({ where: { orgId: auth.org.id } }),
    prisma.customRule.findMany({ where: { orgId: auth.org.id }, orderBy: { createdAt: 'asc' } }),
  ]);

  const toolMap: Record<string, { mode: string; uploads: string }> = {};
  for (const row of tools) toolMap[row.tool] = { mode: row.mode, uploads: row.uploads };

  // The extension needs patterns to match locally. It does not need the
  // human label. Session responses include the label for the dashboard.
  const rulePayload = rules.map((rule) => {
    const base = {
      id: rule.publicId,
      kind: rule.kind,
      pattern: rule.pattern,
      severity: rule.severity,
      enabled: rule.enabled,
    };
    return auth.via === 'session' ? { ...base, name: rule.name } : base;
  });

  return NextResponse.json({
    retentionDays: auth.org.retentionDays,
    tools: toolMap,
    rules: rulePayload,
  }, { headers });
}

export async function PUT(req: NextRequest) {
  if (!isSameOrigin(req)) return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  if (user.role !== 'admin') return NextResponse.json({ error: 'forbidden' }, { status: 403 });

  const body = await req.json().catch(() => null);
  const parsed = parsePolicyBody(body, user.org.retentionDays);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });

  const existing = await prisma.customRule.findMany({ where: { orgId: user.orgId } });
  const byPublic = new Map(existing.map((rule) => [rule.publicId, rule]));

  for (const rule of parsed.value.rules) {
    if (rule.id && !byPublic.has(rule.id)) {
      return NextResponse.json({ error: 'Onbekende regel' }, { status: 400 });
    }
  }

  await prisma.$transaction(async (tx) => {
    await tx.organization.update({
      where: { id: user.orgId },
      data: { retentionDays: parsed.value.retentionDays },
    });
    await tx.toolPolicy.deleteMany({ where: { orgId: user.orgId } });
    if (parsed.value.tools.length) {
      await tx.toolPolicy.createMany({
        data: parsed.value.tools.map((row) => ({
          orgId: user.orgId,
          tool: row.tool,
          mode: row.mode,
          uploads: row.uploads,
        })),
      });
    }

    const keep = new Set<string>();
    for (const rule of parsed.value.rules) {
      if (rule.id && byPublic.has(rule.id)) {
        keep.add(rule.id);
        await tx.customRule.update({
          where: { id: byPublic.get(rule.id)!.id },
          data: {
            name: rule.name,
            kind: rule.kind,
            pattern: rule.pattern,
            severity: rule.severity,
            enabled: rule.enabled,
          },
        });
      } else {
        const publicId = newPublicId();
        keep.add(publicId);
        await tx.customRule.create({
          data: {
            orgId: user.orgId,
            publicId,
            name: rule.name,
            kind: rule.kind,
            pattern: rule.pattern,
            severity: rule.severity,
            enabled: rule.enabled,
          },
        });
      }
    }
    const drop = existing.filter((rule) => !keep.has(rule.publicId)).map((rule) => rule.id);
    if (drop.length) await tx.customRule.deleteMany({ where: { id: { in: drop }, orgId: user.orgId } });
  });

  auditLog({
    type: 'policy.updated',
    userId: user.id,
    orgId: user.orgId,
    ipAddress: clientIp(req),
    userAgent: req.headers.get('user-agent') ?? undefined,
    details: { tools: parsed.value.tools.length, rules: parsed.value.rules.length, retentionDays: parsed.value.retentionDays },
  });

  return NextResponse.json({ ok: true });
}
