-- AlterTable
ALTER TABLE "installed_plugins" ADD COLUMN     "licence" JSONB,
ADD COLUMN     "licenceKey" TEXT,
ADD COLUMN     "trialStartedAt" TIMESTAMP(3);
