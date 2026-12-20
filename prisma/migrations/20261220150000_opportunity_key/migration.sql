-- AlterTable
ALTER TABLE "Proposal" ADD COLUMN     "opportunityKey" TEXT;

-- CreateIndex
CREATE INDEX "Proposal_brandId_opportunityKey_idx" ON "Proposal"("brandId", "opportunityKey");

