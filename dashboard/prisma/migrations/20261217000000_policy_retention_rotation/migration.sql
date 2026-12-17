-- Per-tool policy, custom rules, retention, and API-key rotation grace.

ALTER TABLE "Organization" ADD COLUMN "apiKeyPrevious" TEXT;
ALTER TABLE "Organization" ADD COLUMN "apiKeyRotatedAt" TIMESTAMP(3);
ALTER TABLE "Organization" ADD COLUMN "retentionDays" INTEGER NOT NULL DEFAULT 365;

CREATE UNIQUE INDEX "Organization_apiKeyPrevious_key" ON "Organization"("apiKeyPrevious");

CREATE TABLE "ToolPolicy" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "tool" TEXT NOT NULL,
    "mode" TEXT NOT NULL DEFAULT 'inherit',
    "uploads" TEXT NOT NULL DEFAULT 'inherit',

    CONSTRAINT "ToolPolicy_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ToolPolicy_orgId_tool_key" ON "ToolPolicy"("orgId", "tool");
CREATE INDEX "ToolPolicy_orgId_idx" ON "ToolPolicy"("orgId");

ALTER TABLE "ToolPolicy" ADD CONSTRAINT "ToolPolicy_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "CustomRule" (
    "id" TEXT NOT NULL,
    "publicId" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "pattern" TEXT NOT NULL,
    "severity" TEXT NOT NULL DEFAULT 'medium',
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CustomRule_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "CustomRule_publicId_key" ON "CustomRule"("publicId");
CREATE INDEX "CustomRule_orgId_idx" ON "CustomRule"("orgId");

ALTER TABLE "CustomRule" ADD CONSTRAINT "CustomRule_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
