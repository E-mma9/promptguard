import { prisma } from './db';

const DAY = 24 * 60 * 60 * 1000;
const AUDIT_DAYS = 730;

export async function purgeExpired(): Promise<{ detections: number; audits: number }> {
  const orgs = await prisma.organization.findMany({ select: { id: true, retentionDays: true } });
  let detections = 0;
  for (const org of orgs) {
    const days = Math.min(3650, Math.max(30, org.retentionDays || 365));
    const cutoff = new Date(Date.now() - days * DAY);
    const result = await prisma.detection.deleteMany({
      where: { orgId: org.id, detectedAt: { lt: cutoff } },
    });
    detections += result.count;
  }
  const audits = await prisma.auditLog.deleteMany({
    where: { createdAt: { lt: new Date(Date.now() - AUDIT_DAYS * DAY) } },
  });
  return { detections, audits: audits.count };
}

let lastPurge = 0;

// Ingest calls this so a self-hosted stack without a scheduler still expires
// rows. At most once an hour per process.
export async function purgeExpiredIfDue(): Promise<void> {
  const now = Date.now();
  if (now - lastPurge < 60 * 60 * 1000) return;
  lastPurge = now;
  try {
    await purgeExpired();
  } catch {
    lastPurge = 0;
  }
}
