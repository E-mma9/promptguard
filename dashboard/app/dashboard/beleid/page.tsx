import { requireUser } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { PageHeader } from '@/components/PageHeader';
import { PolicyEditor } from './PolicyEditor';

export const dynamic = 'force-dynamic';

export default async function PolicyPage() {
  const user = await requireUser();
  const [tools, rules] = await Promise.all([
    prisma.toolPolicy.findMany({ where: { orgId: user.orgId } }),
    prisma.customRule.findMany({ where: { orgId: user.orgId }, orderBy: { createdAt: 'asc' } }),
  ]);

  return (
    <div>
      <PageHeader
        title="Beleid"
        description="Per tool toestaan of blokkeren, uploads beperken, en eigen regels naar de extensie sturen. Alles blijft metadata."
      />
      <div className="px-8 py-7 max-w-4xl">
        <PolicyEditor
          canEdit={user.role === 'admin'}
          retentionDays={user.org.retentionDays}
          tools={tools.map((row) => ({ tool: row.tool, mode: row.mode, uploads: row.uploads }))}
          rules={rules.map((rule) => ({
            id: rule.publicId,
            name: rule.name,
            kind: rule.kind === 'regex' ? 'regex' : 'wordlist',
            pattern: rule.pattern,
            severity: rule.severity === 'high' || rule.severity === 'low' ? rule.severity : 'medium',
            enabled: rule.enabled,
          }))}
        />
      </div>
    </div>
  );
}
