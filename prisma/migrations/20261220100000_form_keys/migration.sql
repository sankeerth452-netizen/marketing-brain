-- AlterTable
ALTER TABLE "ApiKey" ADD COLUMN     "formKey" TEXT;

-- AlterTable
ALTER TABLE "Campaign" ADD COLUMN     "formKey" TEXT;

-- AlterTable
ALTER TABLE "ChannelPlan" ADD COLUMN     "formKey" TEXT;

-- AlterTable
ALTER TABLE "Decision" ADD COLUMN     "formKey" TEXT;

-- AlterTable
ALTER TABLE "Dependency" ADD COLUMN     "formKey" TEXT;

-- AlterTable
ALTER TABLE "FeeSchedule" ADD COLUMN     "formKey" TEXT;

-- AlterTable
ALTER TABLE "InsightUse" ADD COLUMN     "formKey" TEXT;

-- AlterTable
ALTER TABLE "Launch" ADD COLUMN     "formKey" TEXT;

-- AlterTable
ALTER TABLE "StrategyItem" ADD COLUMN     "formKey" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "ApiKey_brandId_createdById_formKey_key" ON "ApiKey"("brandId", "createdById", "formKey");

-- CreateIndex
CREATE UNIQUE INDEX "Campaign_brandId_ownerId_formKey_key" ON "Campaign"("brandId", "ownerId", "formKey");

-- CreateIndex
CREATE UNIQUE INDEX "ChannelPlan_brandId_createdById_formKey_key" ON "ChannelPlan"("brandId", "createdById", "formKey");

-- CreateIndex
CREATE UNIQUE INDEX "Decision_brandId_decidedById_formKey_key" ON "Decision"("brandId", "decidedById", "formKey");

-- CreateIndex
CREATE UNIQUE INDEX "Dependency_brandId_createdById_formKey_key" ON "Dependency"("brandId", "createdById", "formKey");

-- CreateIndex
CREATE UNIQUE INDEX "FeeSchedule_brandId_createdById_formKey_key" ON "FeeSchedule"("brandId", "createdById", "formKey");

-- CreateIndex
CREATE UNIQUE INDEX "InsightUse_brandId_recordedById_formKey_key" ON "InsightUse"("brandId", "recordedById", "formKey");

-- CreateIndex
CREATE UNIQUE INDEX "Launch_brandId_createdById_formKey_key" ON "Launch"("brandId", "createdById", "formKey");

-- CreateIndex
CREATE UNIQUE INDEX "StrategyItem_brandId_createdById_formKey_key" ON "StrategyItem"("brandId", "createdById", "formKey");

