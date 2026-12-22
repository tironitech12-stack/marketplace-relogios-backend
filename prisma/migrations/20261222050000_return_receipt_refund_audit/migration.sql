ALTER TABLE "ReturnRequest" ADD COLUMN "receivedAt" TIMESTAMP(3);
ALTER TABLE "ReturnRequest" ADD COLUMN "receivedNote" TEXT;
ALTER TABLE "ReturnRequest" ADD COLUMN "refundAmountCents" INTEGER;
