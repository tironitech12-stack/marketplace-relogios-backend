CREATE TABLE "SellerPayout" (
  "id" UUID NOT NULL,
  "orderId" UUID NOT NULL,
  "amountCents" INTEGER NOT NULL,
  "transferReference" TEXT NOT NULL,
  "recordedById" UUID NOT NULL,
  "note" TEXT,
  "recordedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "SellerPayout_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "SellerPayout_amountCents_check" CHECK ("amountCents" > 0)
);
CREATE UNIQUE INDEX "SellerPayout_orderId_key" ON "SellerPayout"("orderId");
CREATE UNIQUE INDEX "SellerPayout_transferReference_key" ON "SellerPayout"("transferReference");
CREATE INDEX "SellerPayout_recordedAt_idx" ON "SellerPayout"("recordedAt");
ALTER TABLE "SellerPayout" ADD CONSTRAINT "SellerPayout_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "SellerPayout" ADD CONSTRAINT "SellerPayout_recordedById_fkey" FOREIGN KEY ("recordedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
