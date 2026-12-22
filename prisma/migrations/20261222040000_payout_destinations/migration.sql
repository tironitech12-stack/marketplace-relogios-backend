CREATE TYPE "PayoutDestinationKind" AS ENUM ('PIX', 'BANK');
CREATE TYPE "PayoutDestinationStatus" AS ENUM ('PENDING', 'VERIFIED', 'REJECTED');
CREATE TABLE "PayoutDestination" (
  "id" UUID NOT NULL,
  "sellerId" UUID NOT NULL,
  "kind" "PayoutDestinationKind" NOT NULL,
  "holderName" TEXT NOT NULL,
  "holderDocument" TEXT NOT NULL,
  "pixKeyType" TEXT,
  "pixKey" TEXT,
  "bankCode" TEXT,
  "agency" TEXT,
  "account" TEXT,
  "accountDigit" TEXT,
  "accountType" TEXT,
  "status" "PayoutDestinationStatus" NOT NULL DEFAULT 'PENDING',
  "version" INTEGER NOT NULL DEFAULT 1,
  "reviewNote" TEXT,
  "reviewedAt" TIMESTAMP(3),
  "reviewedById" UUID,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "PayoutDestination_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "PayoutDestination_version_check" CHECK ("version" > 0),
  CONSTRAINT "PayoutDestination_kind_fields_check" CHECK (
    ("kind" = 'PIX' AND "pixKeyType" IS NOT NULL AND "pixKey" IS NOT NULL AND "bankCode" IS NULL AND "agency" IS NULL AND "account" IS NULL AND "accountDigit" IS NULL AND "accountType" IS NULL)
    OR ("kind" = 'BANK' AND "pixKeyType" IS NULL AND "pixKey" IS NULL AND "bankCode" IS NOT NULL AND "agency" IS NOT NULL AND "account" IS NOT NULL AND "accountDigit" IS NOT NULL AND "accountType" IS NOT NULL)
  )
);
CREATE UNIQUE INDEX "PayoutDestination_sellerId_key" ON "PayoutDestination"("sellerId");
ALTER TABLE "PayoutDestination" ADD CONSTRAINT "PayoutDestination_sellerId_fkey" FOREIGN KEY ("sellerId") REFERENCES "SellerProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PayoutDestination" ADD CONSTRAINT "PayoutDestination_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "PayoutDestination" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "SellerPayout" ADD COLUMN "destinationSnapshot" JSONB, ADD COLUMN "receiptUrl" TEXT;
