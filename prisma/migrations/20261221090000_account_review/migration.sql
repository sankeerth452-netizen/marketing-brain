-- CreateEnum
CREATE TYPE "OutcomeUnit" AS ENUM ('money', 'count', 'percent');

-- CreateEnum
CREATE TYPE "Coverage" AS ENUM ('missing', 'partial', 'reconciled');

-- AlterTable
ALTER TABLE "Brand" ADD COLUMN     "businessModel" TEXT,
ADD COLUMN     "outcomeMetric" TEXT,
ADD COLUMN     "outcomeSource" TEXT,
ADD COLUMN     "outcomeUnit" "OutcomeUnit",
ADD COLUMN     "reportingOwner" TEXT;

-- AlterTable
ALTER TABLE "Decision" ADD COLUMN     "doneNote" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "doneOn" DATE,
ADD COLUMN     "owner" TEXT,
ADD COLUMN     "reviewBy" DATE;

-- AlterTable
ALTER TABLE "Update" ADD COLUMN     "response" TEXT;

-- CreateTable
CREATE TABLE "OutcomeScore" (
    "id" TEXT NOT NULL,
    "brandId" TEXT NOT NULL,
    "month" DATE NOT NULL,
    "metric" TEXT NOT NULL,
    "metricKey" TEXT NOT NULL,
    "unit" "OutcomeUnit" NOT NULL,
    "target" DOUBLE PRECISION NOT NULL,
    "observed" DOUBLE PRECISION,
    "coverage" "Coverage" NOT NULL DEFAULT 'missing',
    "dataThrough" DATE,
    "source" TEXT NOT NULL,
    "dataOwner" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "updatedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "formKey" TEXT,

    CONSTRAINT "OutcomeScore_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChannelMonth" (
    "id" TEXT NOT NULL,
    "brandId" TEXT NOT NULL,
    "channelId" TEXT NOT NULL,
    "agencyId" TEXT,
    "month" DATE NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'AUD',
    "feeCents" INTEGER NOT NULL,
    "plannedCents" INTEGER NOT NULL,
    "actualCents" INTEGER NOT NULL,
    "mediaPayer" "Payer" NOT NULL DEFAULT 'client_paid',
    "createdById" TEXT NOT NULL,
    "updatedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "formKey" TEXT,

    CONSTRAINT "ChannelMonth_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReportNote" (
    "id" TEXT NOT NULL,
    "brandId" TEXT NOT NULL,
    "month" DATE NOT NULL,
    "body" TEXT NOT NULL,
    "updatedById" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ReportNote_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CaseStudy" (
    "id" TEXT NOT NULL,
    "brandId" TEXT NOT NULL,
    "campaignId" TEXT,
    "title" TEXT NOT NULL,
    "publicName" TEXT NOT NULL,
    "intro" TEXT NOT NULL,
    "challenge" TEXT NOT NULL DEFAULT '',
    "approach" TEXT NOT NULL DEFAULT '',
    "results" TEXT NOT NULL DEFAULT '',
    "learning" TEXT NOT NULL DEFAULT '',
    "investment" TEXT,
    "includesFinance" BOOLEAN NOT NULL DEFAULT false,
    "createdById" TEXT NOT NULL,
    "updatedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "formKey" TEXT,

    CONSTRAINT "CaseStudy_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "OutcomeScore_brandId_month_metricKey_key" ON "OutcomeScore"("brandId", "month", "metricKey");

-- CreateIndex
CREATE UNIQUE INDEX "OutcomeScore_brandId_createdById_formKey_key" ON "OutcomeScore"("brandId", "createdById", "formKey");

-- CreateIndex
CREATE UNIQUE INDEX "ChannelMonth_brandId_channelId_month_key" ON "ChannelMonth"("brandId", "channelId", "month");

-- CreateIndex
CREATE UNIQUE INDEX "ReportNote_brandId_month_key" ON "ReportNote"("brandId", "month");

-- CreateIndex
CREATE UNIQUE INDEX "CaseStudy_brandId_createdById_formKey_key" ON "CaseStudy"("brandId", "createdById", "formKey");

-- AddForeignKey
ALTER TABLE "OutcomeScore" ADD CONSTRAINT "OutcomeScore_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChannelMonth" ADD CONSTRAINT "ChannelMonth_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChannelMonth" ADD CONSTRAINT "ChannelMonth_channelId_fkey" FOREIGN KEY ("channelId") REFERENCES "Channel"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChannelMonth" ADD CONSTRAINT "ChannelMonth_agencyId_fkey" FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReportNote" ADD CONSTRAINT "ReportNote_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CaseStudy" ADD CONSTRAINT "CaseStudy_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CaseStudy" ADD CONSTRAINT "CaseStudy_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE SET NULL ON UPDATE CASCADE;

