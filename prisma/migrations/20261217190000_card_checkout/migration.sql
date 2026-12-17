ALTER TABLE "PaymentSession" ADD COLUMN "asaasCheckoutId" TEXT;
CREATE UNIQUE INDEX "PaymentSession_asaasCheckoutId_key" ON "PaymentSession"("asaasCheckoutId");
