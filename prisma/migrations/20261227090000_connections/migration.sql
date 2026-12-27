-- AlterTable
ALTER TABLE "ChatMessage" ADD COLUMN     "helpful" BOOLEAN;

-- CreateTable
CREATE TABLE "JobRun" (
    "id" TEXT NOT NULL,
    "brandId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),
    "report" JSONB,

    CONSTRAINT "JobRun_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "JobRun_brandId_kind_day_key" ON "JobRun"("brandId", "kind", "day");

-- AddForeignKey
ALTER TABLE "JobRun" ADD CONSTRAINT "JobRun_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE CASCADE ON UPDATE CASCADE;
