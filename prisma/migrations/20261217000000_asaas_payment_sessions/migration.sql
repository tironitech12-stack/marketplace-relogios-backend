CREATE TABLE "PaymentSession" (
  "id" UUID NOT NULL,
  "buyerId" UUID NOT NULL,
  "requestKey" TEXT NOT NULL,
  "method" TEXT NOT NULL,
  "amountCents" INTEGER NOT NULL DEFAULT 0,
  "status" TEXT NOT NULL DEFAULT 'CREATING',
  "asaasCustomerId" TEXT,
  "asaasPaymentId" TEXT,
  "invoiceUrl" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "PaymentSession_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "PaymentSession_buyerId_requestKey_key" ON "PaymentSession"("buyerId", "requestKey");
CREATE UNIQUE INDEX "PaymentSession_asaasPaymentId_key" ON "PaymentSession"("asaasPaymentId");
CREATE INDEX "PaymentSession_status_idx" ON "PaymentSession"("status");
ALTER TABLE "PaymentSession" ADD CONSTRAINT "PaymentSession_buyerId_fkey" FOREIGN KEY ("buyerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Order" ADD COLUMN "paymentSessionId" UUID;
CREATE INDEX "Order_paymentSessionId_idx" ON "Order"("paymentSessionId");
ALTER TABLE "Order" ADD CONSTRAINT "Order_paymentSessionId_fkey" FOREIGN KEY ("paymentSessionId") REFERENCES "PaymentSession"("id") ON DELETE SET NULL ON UPDATE CASCADE;
