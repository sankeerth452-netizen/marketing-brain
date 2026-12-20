-- CreateExtension
CREATE EXTENSION IF NOT EXISTS "pg_trgm";

-- CreateEnum
CREATE TYPE "StrategyKind" AS ENUM ('goal', 'audience', 'positioning', 'message', 'moment', 'measure');

-- CreateEnum
CREATE TYPE "DecisionOutcome" AS ENUM ('approved', 'rejected', 'superseded');

-- CreateEnum
CREATE TYPE "CampaignStatus" AS ENUM ('planning', 'live', 'reviewed');

-- CreateEnum
CREATE TYPE "PlanStatus" AS ENUM ('planned', 'live', 'reviewed');

-- CreateEnum
CREATE TYPE "DependencyStatus" AS ENUM ('open', 'done');

-- CreateEnum
CREATE TYPE "ProposalStatus" AS ENUM ('draft', 'pending', 'accepted', 'amended', 'deferred', 'dismissed');

-- CreateEnum
CREATE TYPE "TaskStatus" AS ENUM ('todo', 'doing', 'done', 'cancelled');

-- CreateEnum
CREATE TYPE "Direction" AS ENUM ('up', 'down');

-- CreateEnum
CREATE TYPE "Comparison" AS ENUM ('before_after', 'new_page');

-- CreateEnum
CREATE TYPE "OutcomeResult" AS ENUM ('gain', 'decline', 'flat', 'inconclusive');

-- CreateEnum
CREATE TYPE "EvidenceStrength" AS ENUM ('strong', 'moderate', 'weak');

-- CreateEnum
CREATE TYPE "BriefItemStatus" AS ENUM ('proposed', 'approved', 'rejected');

-- CreateEnum
CREATE TYPE "Cadence" AS ENUM ('one_off', 'monthly', 'annual');

-- CreateEnum
CREATE TYPE "Payer" AS ENUM ('agency_billable', 'client_paid');

-- CreateEnum
CREATE TYPE "FeeKind" AS ENUM ('agency_fee', 'media_spend');

-- CreateEnum
CREATE TYPE "InvoiceStatus" AS ENUM ('draft', 'issued', 'paid');

-- CreateEnum
CREATE TYPE "SourceKind" AS ENUM ('ga4', 'search_console', 'sample');

-- AlterTable
ALTER TABLE "Membership" ADD COLUMN     "defaultChannelId" TEXT;

-- AlterTable
ALTER TABLE "Update" ADD COLUMN     "audience" TEXT,
ADD COLUMN     "campaignId" TEXT,
ADD COLUMN     "datasetVersion" TEXT;

-- CreateTable
CREATE TABLE "StrategyItem" (
    "id" TEXT NOT NULL,
    "brandId" TEXT NOT NULL,
    "lineageId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "kind" "StrategyKind" NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL DEFAULT '',
    "metric" TEXT,
    "baseline" TEXT,
    "target" TEXT,
    "ownerId" TEXT,
    "happensOn" DATE,
    "effectiveFrom" DATE NOT NULL,
    "effectiveTo" DATE,
    "reason" TEXT NOT NULL DEFAULT '',
    "sourceUrl" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StrategyItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Decision" (
    "id" TEXT NOT NULL,
    "brandId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "outcome" "DecisionOutcome" NOT NULL,
    "reason" TEXT NOT NULL,
    "decidedOn" DATE NOT NULL,
    "decidedById" TEXT NOT NULL,
    "proposalId" TEXT,
    "sourceUrl" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Decision_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Campaign" (
    "id" TEXT NOT NULL,
    "brandId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "summary" TEXT NOT NULL DEFAULT '',
    "startsOn" DATE NOT NULL,
    "endsOn" DATE NOT NULL,
    "launchOn" DATE,
    "status" "CampaignStatus" NOT NULL DEFAULT 'planning',
    "ownerId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Campaign_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChannelPlan" (
    "id" TEXT NOT NULL,
    "brandId" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "channelId" TEXT NOT NULL,
    "agencyId" TEXT,
    "scope" "Scope" NOT NULL DEFAULT 'brand_shared',
    "currentVersion" INTEGER NOT NULL DEFAULT 1,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ChannelPlan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChannelPlanVersion" (
    "id" TEXT NOT NULL,
    "planId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "objective" TEXT NOT NULL,
    "audience" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "messageLineageId" TEXT,
    "brief" TEXT NOT NULL DEFAULT '',
    "assets" TEXT NOT NULL DEFAULT '',
    "startsOn" DATE NOT NULL,
    "endsOn" DATE NOT NULL,
    "launchOn" DATE,
    "status" "PlanStatus" NOT NULL DEFAULT 'planned',
    "ownerId" TEXT NOT NULL,
    "changeNote" TEXT NOT NULL DEFAULT '',
    "proposalId" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ChannelPlanVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Dependency" (
    "id" TEXT NOT NULL,
    "brandId" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "neededByPlanId" TEXT,
    "title" TEXT NOT NULL,
    "neededOn" DATE,
    "ownerChannelId" TEXT,
    "ownerUserId" TEXT,
    "status" "DependencyStatus" NOT NULL DEFAULT 'open',
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Dependency_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Proposal" (
    "id" TEXT NOT NULL,
    "brandId" TEXT NOT NULL,
    "campaignId" TEXT,
    "title" TEXT NOT NULL,
    "rationale" TEXT NOT NULL,
    "change" TEXT NOT NULL,
    "planChanges" JSONB,
    "targetPlanId" TEXT,
    "targetDependencyId" TEXT,
    "fromChannelId" TEXT,
    "agencyId" TEXT,
    "createdById" TEXT NOT NULL,
    "decisionOwnerId" TEXT NOT NULL,
    "dueOn" DATE,
    "status" "ProposalStatus" NOT NULL DEFAULT 'draft',
    "routedAt" TIMESTAMP(3),
    "decidedById" TEXT,
    "decidedAt" TIMESTAMP(3),
    "decisionNote" TEXT,
    "reviewOn" DATE,
    "formKey" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Proposal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProposalSource" (
    "proposalId" TEXT NOT NULL,
    "updateId" TEXT NOT NULL,

    CONSTRAINT "ProposalSource_pkey" PRIMARY KEY ("proposalId","updateId")
);

-- CreateTable
CREATE TABLE "ProposalChannel" (
    "proposalId" TEXT NOT NULL,
    "channelId" TEXT NOT NULL,

    CONSTRAINT "ProposalChannel_pkey" PRIMARY KEY ("proposalId","channelId")
);

-- CreateTable
CREATE TABLE "Task" (
    "id" TEXT NOT NULL,
    "brandId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "detail" TEXT NOT NULL DEFAULT '',
    "status" "TaskStatus" NOT NULL DEFAULT 'todo',
    "campaignId" TEXT,
    "planId" TEXT,
    "launchId" TEXT,
    "briefId" TEXT,
    "ownerChannelId" TEXT,
    "creatorId" TEXT NOT NULL,
    "assigneeId" TEXT,
    "implementerId" TEXT,
    "startsOn" DATE,
    "dueOn" DATE,
    "completedOn" DATE,
    "reviewOn" DATE,
    "assets" TEXT NOT NULL DEFAULT '',
    "proposalId" TEXT,
    "briefItemId" TEXT,
    "followUpOfId" TEXT,
    "formKey" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Task_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TaskDependency" (
    "taskId" TEXT NOT NULL,
    "dependsOnId" TEXT NOT NULL,

    CONSTRAINT "TaskDependency_pkey" PRIMARY KEY ("taskId","dependsOnId")
);

-- CreateTable
CREATE TABLE "Launch" (
    "id" TEXT NOT NULL,
    "brandId" TEXT NOT NULL,
    "campaignId" TEXT,
    "title" TEXT NOT NULL,
    "targets" TEXT[],
    "kpi" TEXT NOT NULL,
    "metric" TEXT NOT NULL DEFAULT 'sessions',
    "direction" "Direction" NOT NULL DEFAULT 'up',
    "comparison" "Comparison" NOT NULL DEFAULT 'before_after',
    "releasedOn" DATE,
    "reviewOn" DATE,
    "createdById" TEXT NOT NULL,
    "implementerId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Launch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Outcome" (
    "id" TEXT NOT NULL,
    "brandId" TEXT NOT NULL,
    "launchId" TEXT,
    "title" TEXT NOT NULL,
    "result" "OutcomeResult" NOT NULL,
    "strength" "EvidenceStrength" NOT NULL,
    "summary" TEXT NOT NULL,
    "caveat" TEXT NOT NULL DEFAULT '',
    "baseline" TEXT,
    "current" TEXT,
    "reviewedOn" DATE NOT NULL,
    "reviewedById" TEXT NOT NULL,
    "approved" BOOLEAN NOT NULL DEFAULT false,
    "approvedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Outcome_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InsightUse" (
    "id" TEXT NOT NULL,
    "brandId" TEXT NOT NULL,
    "updateId" TEXT NOT NULL,
    "channelId" TEXT NOT NULL,
    "planId" TEXT,
    "proposalId" TEXT,
    "outcomeId" TEXT,
    "action" TEXT NOT NULL,
    "usedOn" DATE NOT NULL,
    "recordedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InsightUse_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SimilarityDecision" (
    "id" TEXT NOT NULL,
    "brandId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "draftTitle" TEXT NOT NULL,
    "matchType" TEXT NOT NULL,
    "matchId" TEXT NOT NULL,
    "choice" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SimilarityDecision_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Brief" (
    "id" TEXT NOT NULL,
    "brandId" TEXT NOT NULL,
    "lineageId" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "extracted" JSONB,
    "createdById" TEXT NOT NULL,
    "formKey" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Brief_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BriefItem" (
    "id" TEXT NOT NULL,
    "briefId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "rationale" TEXT NOT NULL,
    "suggestedChannelId" TEXT,
    "dependency" TEXT NOT NULL DEFAULT '',
    "kpi" TEXT NOT NULL DEFAULT '',
    "reviewAfterDays" INTEGER NOT NULL DEFAULT 28,
    "supportingIds" TEXT[],
    "status" "BriefItemStatus" NOT NULL DEFAULT 'proposed',
    "decidedById" TEXT,
    "decidedAt" TIMESTAMP(3),
    "rejectReason" TEXT,

    CONSTRAINT "BriefItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Conversation" (
    "id" TEXT NOT NULL,
    "brandId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "channelId" TEXT,
    "campaignId" TEXT,
    "fromDay" DATE,
    "toDay" DATE,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Conversation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChatMessage" (
    "id" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "answer" JSONB,
    "citedRefs" TEXT[],
    "channelId" TEXT,
    "formKey" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ChatMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FactsCache" (
    "id" TEXT NOT NULL,
    "brandId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "facts" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FactsCache_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UsageEvent" (
    "id" TEXT NOT NULL,
    "brandId" TEXT NOT NULL,
    "userId" TEXT,
    "feature" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "inputTokens" INTEGER NOT NULL,
    "outputTokens" INTEGER NOT NULL,
    "cachedTokens" INTEGER NOT NULL DEFAULT 0,
    "costMicros" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UsageEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Notification" (
    "id" TEXT NOT NULL,
    "brandId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "recordType" TEXT NOT NULL,
    "recordId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "link" TEXT NOT NULL,
    "finance" BOOLEAN NOT NULL DEFAULT false,
    "readAt" TIMESTAMP(3),
    "dismissedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ApiKey" (
    "id" TEXT NOT NULL,
    "brandId" TEXT NOT NULL,
    "agencyId" TEXT,
    "name" TEXT NOT NULL,
    "prefix" TEXT NOT NULL,
    "keyHash" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "lastUsedAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ApiKey_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FeeSchedule" (
    "id" TEXT NOT NULL,
    "brandId" TEXT NOT NULL,
    "agencyId" TEXT,
    "channelId" TEXT,
    "label" TEXT NOT NULL,
    "kind" "FeeKind" NOT NULL,
    "payer" "Payer" NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'AUD',
    "amountCents" INTEGER NOT NULL,
    "cadence" "Cadence" NOT NULL,
    "startsOn" DATE NOT NULL,
    "endsOn" DATE,
    "nextInvoiceOn" DATE,
    "paymentTermsDays" INTEGER NOT NULL DEFAULT 14,
    "plannedCents" INTEGER,
    "actualCents" INTEGER,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FeeSchedule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FeeScheduleChange" (
    "id" TEXT NOT NULL,
    "scheduleId" TEXT NOT NULL,
    "changedById" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "snapshot" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FeeScheduleChange_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Invoice" (
    "id" TEXT NOT NULL,
    "brandId" TEXT NOT NULL,
    "scheduleId" TEXT NOT NULL,
    "occurrenceOn" DATE NOT NULL,
    "amountCents" INTEGER NOT NULL,
    "currency" TEXT NOT NULL,
    "status" "InvoiceStatus" NOT NULL DEFAULT 'draft',
    "dueOn" DATE NOT NULL,
    "issuedOn" DATE,
    "paidOn" DATE,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Invoice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AnalyticsSource" (
    "id" TEXT NOT NULL,
    "brandId" TEXT NOT NULL,
    "kind" "SourceKind" NOT NULL,
    "property" TEXT NOT NULL,
    "timezone" TEXT NOT NULL DEFAULT 'Australia/Sydney',
    "status" TEXT NOT NULL DEFAULT 'ok',
    "lastSuccessAt" TIMESTAMP(3),
    "dataThrough" DATE,
    "lastError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AnalyticsSource_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MetricDaily" (
    "id" TEXT NOT NULL,
    "sourceId" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "page" TEXT NOT NULL,
    "metric" TEXT NOT NULL,
    "value" DOUBLE PRECISION NOT NULL,

    CONSTRAINT "MetricDaily_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SyncRun" (
    "id" TEXT NOT NULL,
    "sourceId" TEXT NOT NULL,
    "fromDay" DATE NOT NULL,
    "toDay" DATE NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),
    "status" TEXT NOT NULL DEFAULT 'running',
    "rows" INTEGER NOT NULL DEFAULT 0,
    "error" TEXT,

    CONSTRAINT "SyncRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TrackingNote" (
    "id" TEXT NOT NULL,
    "sourceId" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "note" TEXT NOT NULL,

    CONSTRAINT "TrackingNote_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "StrategyItem_brandId_kind_idx" ON "StrategyItem"("brandId", "kind");

-- CreateIndex
CREATE UNIQUE INDEX "StrategyItem_lineageId_version_key" ON "StrategyItem"("lineageId", "version");

-- CreateIndex
CREATE UNIQUE INDEX "Decision_proposalId_key" ON "Decision"("proposalId");

-- CreateIndex
CREATE INDEX "Decision_brandId_decidedOn_idx" ON "Decision"("brandId", "decidedOn");

-- CreateIndex
CREATE INDEX "Campaign_brandId_startsOn_idx" ON "Campaign"("brandId", "startsOn");

-- CreateIndex
CREATE INDEX "ChannelPlan_brandId_campaignId_idx" ON "ChannelPlan"("brandId", "campaignId");

-- CreateIndex
CREATE UNIQUE INDEX "ChannelPlanVersion_proposalId_key" ON "ChannelPlanVersion"("proposalId");

-- CreateIndex
CREATE UNIQUE INDEX "ChannelPlanVersion_planId_version_key" ON "ChannelPlanVersion"("planId", "version");

-- CreateIndex
CREATE INDEX "Dependency_brandId_status_idx" ON "Dependency"("brandId", "status");

-- CreateIndex
CREATE INDEX "Proposal_brandId_status_idx" ON "Proposal"("brandId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "Proposal_brandId_createdById_formKey_key" ON "Proposal"("brandId", "createdById", "formKey");

-- CreateIndex
CREATE UNIQUE INDEX "Task_proposalId_key" ON "Task"("proposalId");

-- CreateIndex
CREATE UNIQUE INDEX "Task_briefItemId_key" ON "Task"("briefItemId");

-- CreateIndex
CREATE INDEX "Task_brandId_status_idx" ON "Task"("brandId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "Task_brandId_creatorId_formKey_key" ON "Task"("brandId", "creatorId", "formKey");

-- CreateIndex
CREATE INDEX "Launch_brandId_reviewOn_idx" ON "Launch"("brandId", "reviewOn");

-- CreateIndex
CREATE UNIQUE INDEX "Outcome_launchId_key" ON "Outcome"("launchId");

-- CreateIndex
CREATE INDEX "Outcome_brandId_reviewedOn_idx" ON "Outcome"("brandId", "reviewedOn");

-- CreateIndex
CREATE INDEX "InsightUse_brandId_usedOn_idx" ON "InsightUse"("brandId", "usedOn");

-- CreateIndex
CREATE UNIQUE INDEX "InsightUse_updateId_channelId_proposalId_key" ON "InsightUse"("updateId", "channelId", "proposalId");

-- CreateIndex
CREATE INDEX "SimilarityDecision_brandId_matchType_matchId_idx" ON "SimilarityDecision"("brandId", "matchType", "matchId");

-- CreateIndex
CREATE UNIQUE INDEX "Brief_lineageId_version_key" ON "Brief"("lineageId", "version");

-- CreateIndex
CREATE UNIQUE INDEX "Brief_brandId_createdById_formKey_key" ON "Brief"("brandId", "createdById", "formKey");

-- CreateIndex
CREATE UNIQUE INDEX "BriefItem_briefId_position_key" ON "BriefItem"("briefId", "position");

-- CreateIndex
CREATE INDEX "Conversation_brandId_userId_updatedAt_idx" ON "Conversation"("brandId", "userId", "updatedAt");

-- CreateIndex
CREATE UNIQUE INDEX "ChatMessage_conversationId_formKey_key" ON "ChatMessage"("conversationId", "formKey");

-- CreateIndex
CREATE UNIQUE INDEX "FactsCache_brandId_key_key" ON "FactsCache"("brandId", "key");

-- CreateIndex
CREATE INDEX "UsageEvent_brandId_createdAt_idx" ON "UsageEvent"("brandId", "createdAt");

-- CreateIndex
CREATE INDEX "Notification_userId_readAt_idx" ON "Notification"("userId", "readAt");

-- CreateIndex
CREATE UNIQUE INDEX "Notification_userId_kind_recordId_key" ON "Notification"("userId", "kind", "recordId");

-- CreateIndex
CREATE UNIQUE INDEX "ApiKey_keyHash_key" ON "ApiKey"("keyHash");

-- CreateIndex
CREATE UNIQUE INDEX "Invoice_scheduleId_occurrenceOn_key" ON "Invoice"("scheduleId", "occurrenceOn");

-- CreateIndex
CREATE UNIQUE INDEX "AnalyticsSource_brandId_kind_property_key" ON "AnalyticsSource"("brandId", "kind", "property");

-- CreateIndex
CREATE INDEX "MetricDaily_sourceId_page_metric_day_idx" ON "MetricDaily"("sourceId", "page", "metric", "day");

-- CreateIndex
CREATE UNIQUE INDEX "MetricDaily_sourceId_day_page_metric_key" ON "MetricDaily"("sourceId", "day", "page", "metric");

-- CreateIndex
CREATE INDEX "Update_campaignId_idx" ON "Update"("campaignId");

-- AddForeignKey
ALTER TABLE "Membership" ADD CONSTRAINT "Membership_defaultChannelId_fkey" FOREIGN KEY ("defaultChannelId") REFERENCES "Channel"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Update" ADD CONSTRAINT "Update_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StrategyItem" ADD CONSTRAINT "StrategyItem_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Decision" ADD CONSTRAINT "Decision_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Decision" ADD CONSTRAINT "Decision_proposalId_fkey" FOREIGN KEY ("proposalId") REFERENCES "Proposal"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Campaign" ADD CONSTRAINT "Campaign_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChannelPlan" ADD CONSTRAINT "ChannelPlan_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChannelPlan" ADD CONSTRAINT "ChannelPlan_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChannelPlan" ADD CONSTRAINT "ChannelPlan_channelId_fkey" FOREIGN KEY ("channelId") REFERENCES "Channel"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChannelPlan" ADD CONSTRAINT "ChannelPlan_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChannelPlanVersion" ADD CONSTRAINT "ChannelPlanVersion_planId_fkey" FOREIGN KEY ("planId") REFERENCES "ChannelPlan"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChannelPlanVersion" ADD CONSTRAINT "ChannelPlanVersion_proposalId_fkey" FOREIGN KEY ("proposalId") REFERENCES "Proposal"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Dependency" ADD CONSTRAINT "Dependency_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Dependency" ADD CONSTRAINT "Dependency_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Dependency" ADD CONSTRAINT "Dependency_neededByPlanId_fkey" FOREIGN KEY ("neededByPlanId") REFERENCES "ChannelPlan"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Dependency" ADD CONSTRAINT "Dependency_ownerChannelId_fkey" FOREIGN KEY ("ownerChannelId") REFERENCES "Channel"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Proposal" ADD CONSTRAINT "Proposal_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Proposal" ADD CONSTRAINT "Proposal_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Proposal" ADD CONSTRAINT "Proposal_targetPlanId_fkey" FOREIGN KEY ("targetPlanId") REFERENCES "ChannelPlan"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Proposal" ADD CONSTRAINT "Proposal_targetDependencyId_fkey" FOREIGN KEY ("targetDependencyId") REFERENCES "Dependency"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Proposal" ADD CONSTRAINT "Proposal_fromChannelId_fkey" FOREIGN KEY ("fromChannelId") REFERENCES "Channel"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Proposal" ADD CONSTRAINT "Proposal_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProposalSource" ADD CONSTRAINT "ProposalSource_proposalId_fkey" FOREIGN KEY ("proposalId") REFERENCES "Proposal"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProposalSource" ADD CONSTRAINT "ProposalSource_updateId_fkey" FOREIGN KEY ("updateId") REFERENCES "Update"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProposalChannel" ADD CONSTRAINT "ProposalChannel_proposalId_fkey" FOREIGN KEY ("proposalId") REFERENCES "Proposal"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProposalChannel" ADD CONSTRAINT "ProposalChannel_channelId_fkey" FOREIGN KEY ("channelId") REFERENCES "Channel"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Task" ADD CONSTRAINT "Task_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Task" ADD CONSTRAINT "Task_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Task" ADD CONSTRAINT "Task_planId_fkey" FOREIGN KEY ("planId") REFERENCES "ChannelPlan"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Task" ADD CONSTRAINT "Task_launchId_fkey" FOREIGN KEY ("launchId") REFERENCES "Launch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Task" ADD CONSTRAINT "Task_briefId_fkey" FOREIGN KEY ("briefId") REFERENCES "Brief"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Task" ADD CONSTRAINT "Task_ownerChannelId_fkey" FOREIGN KEY ("ownerChannelId") REFERENCES "Channel"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Task" ADD CONSTRAINT "Task_proposalId_fkey" FOREIGN KEY ("proposalId") REFERENCES "Proposal"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Task" ADD CONSTRAINT "Task_briefItemId_fkey" FOREIGN KEY ("briefItemId") REFERENCES "BriefItem"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Task" ADD CONSTRAINT "Task_followUpOfId_fkey" FOREIGN KEY ("followUpOfId") REFERENCES "Task"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TaskDependency" ADD CONSTRAINT "TaskDependency_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "Task"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TaskDependency" ADD CONSTRAINT "TaskDependency_dependsOnId_fkey" FOREIGN KEY ("dependsOnId") REFERENCES "Task"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Launch" ADD CONSTRAINT "Launch_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Launch" ADD CONSTRAINT "Launch_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Outcome" ADD CONSTRAINT "Outcome_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Outcome" ADD CONSTRAINT "Outcome_launchId_fkey" FOREIGN KEY ("launchId") REFERENCES "Launch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InsightUse" ADD CONSTRAINT "InsightUse_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InsightUse" ADD CONSTRAINT "InsightUse_updateId_fkey" FOREIGN KEY ("updateId") REFERENCES "Update"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InsightUse" ADD CONSTRAINT "InsightUse_channelId_fkey" FOREIGN KEY ("channelId") REFERENCES "Channel"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InsightUse" ADD CONSTRAINT "InsightUse_planId_fkey" FOREIGN KEY ("planId") REFERENCES "ChannelPlan"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InsightUse" ADD CONSTRAINT "InsightUse_proposalId_fkey" FOREIGN KEY ("proposalId") REFERENCES "Proposal"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InsightUse" ADD CONSTRAINT "InsightUse_outcomeId_fkey" FOREIGN KEY ("outcomeId") REFERENCES "Outcome"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SimilarityDecision" ADD CONSTRAINT "SimilarityDecision_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Brief" ADD CONSTRAINT "Brief_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BriefItem" ADD CONSTRAINT "BriefItem_briefId_fkey" FOREIGN KEY ("briefId") REFERENCES "Brief"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Conversation" ADD CONSTRAINT "Conversation_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Conversation" ADD CONSTRAINT "Conversation_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChatMessage" ADD CONSTRAINT "ChatMessage_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "Conversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FactsCache" ADD CONSTRAINT "FactsCache_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UsageEvent" ADD CONSTRAINT "UsageEvent_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ApiKey" ADD CONSTRAINT "ApiKey_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ApiKey" ADD CONSTRAINT "ApiKey_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeeSchedule" ADD CONSTRAINT "FeeSchedule_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeeSchedule" ADD CONSTRAINT "FeeSchedule_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeeSchedule" ADD CONSTRAINT "FeeSchedule_channelId_fkey" FOREIGN KEY ("channelId") REFERENCES "Channel"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeeScheduleChange" ADD CONSTRAINT "FeeScheduleChange_scheduleId_fkey" FOREIGN KEY ("scheduleId") REFERENCES "FeeSchedule"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_scheduleId_fkey" FOREIGN KEY ("scheduleId") REFERENCES "FeeSchedule"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AnalyticsSource" ADD CONSTRAINT "AnalyticsSource_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MetricDaily" ADD CONSTRAINT "MetricDaily_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "AnalyticsSource"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SyncRun" ADD CONSTRAINT "SyncRun_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "AnalyticsSource"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrackingNote" ADD CONSTRAINT "TrackingNote_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "AnalyticsSource"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Rules Prisma cannot express ---------------------------------------------------------------

-- A plan is a draft (its agency only) or shared with the brand; never finance-only.
-- Brand-team plans have no agency, so they can only be shared.
ALTER TABLE "ChannelPlan" ADD CONSTRAINT "ChannelPlan_scope_check"
  CHECK ("scope" <> 'finance_restricted' AND ("scope" = 'brand_shared' OR "agencyId" IS NOT NULL));

ALTER TABLE "Campaign" ADD CONSTRAINT "Campaign_dates_check" CHECK ("endsOn" >= "startsOn");
ALTER TABLE "ChannelPlanVersion" ADD CONSTRAINT "ChannelPlanVersion_dates_check" CHECK ("endsOn" >= "startsOn");
ALTER TABLE "StrategyItem" ADD CONSTRAINT "StrategyItem_dates_check" CHECK ("effectiveTo" IS NULL OR "effectiveTo" >= "effectiveFrom");
ALTER TABLE "StrategyItem" ADD CONSTRAINT "StrategyItem_version_check" CHECK ("version" >= 1);

-- Money is never negative.
ALTER TABLE "FeeSchedule" ADD CONSTRAINT "FeeSchedule_amount_check"
  CHECK ("amountCents" >= 0 AND COALESCE("plannedCents", 0) >= 0 AND COALESCE("actualCents", 0) >= 0);
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_amount_check" CHECK ("amountCents" >= 0);
-- Only agency-billable amounts can be invoiced (checked in code too; this is the backstop).
CREATE OR REPLACE FUNCTION invoice_payer_check() RETURNS trigger AS $$
BEGIN
  IF (SELECT "payer" FROM "FeeSchedule" WHERE "id" = NEW."scheduleId") <> 'agency_billable' THEN
    RAISE EXCEPTION 'Only agency-billable schedules can be invoiced';
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER invoice_payer_check BEFORE INSERT OR UPDATE ON "Invoice"
  FOR EACH ROW EXECUTE FUNCTION invoice_payer_check();

-- Similar-work search: trigram indexes on titles, so paraphrased and repeated work is found fast.
CREATE INDEX "Task_title_trgm" ON "Task" USING gin ("title" gin_trgm_ops);
CREATE INDEX "Proposal_title_trgm" ON "Proposal" USING gin ("title" gin_trgm_ops);
CREATE INDEX "Outcome_title_trgm" ON "Outcome" USING gin ("title" gin_trgm_ops);
CREATE INDEX "Update_title_trgm" ON "Update" USING gin ("title" gin_trgm_ops);
