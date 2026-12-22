CREATE TABLE "EmailNotification" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "orderId" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "trackingCode" TEXT,
    "eventAt" TIMESTAMP(3) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "availableAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sentAt" TIMESTAMP(3),
    "providerMessageId" TEXT,
    "lastError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "EmailNotification_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "EmailNotification_orderId_kind_eventAt_key" ON "EmailNotification"("orderId", "kind", "eventAt");
CREATE INDEX "EmailNotification_status_availableAt_idx" ON "EmailNotification"("status", "availableAt");
ALTER TABLE "EmailNotification" ADD CONSTRAINT "EmailNotification_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE FUNCTION queue_order_email() RETURNS trigger AS $$
BEGIN
  IF NEW."paidAt" IS NOT NULL AND OLD."paidAt" IS DISTINCT FROM NEW."paidAt" THEN
    INSERT INTO "EmailNotification" ("orderId", "kind", "eventAt") VALUES (NEW.id, 'PAYMENT_CONFIRMED', NEW."paidAt") ON CONFLICT DO NOTHING;
  END IF;
  IF NEW."shippedAt" IS NOT NULL AND OLD."shippedAt" IS DISTINCT FROM NEW."shippedAt" THEN
    INSERT INTO "EmailNotification" ("orderId", "kind", "eventAt", "trackingCode") VALUES (NEW.id, 'ORDER_SHIPPED', NEW."shippedAt", NEW."trackingCode") ON CONFLICT DO NOTHING;
  ELSIF NEW."trackingUpdatedAt" IS NOT NULL AND OLD."trackingUpdatedAt" IS DISTINCT FROM NEW."trackingUpdatedAt" AND NEW.status = 'SHIPPED' THEN
    INSERT INTO "EmailNotification" ("orderId", "kind", "eventAt", "trackingCode") VALUES (NEW.id, 'TRACKING_UPDATED', NEW."trackingUpdatedAt", NEW."trackingCode") ON CONFLICT DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER order_email_after_update AFTER UPDATE ON "Order" FOR EACH ROW EXECUTE FUNCTION queue_order_email();

CREATE FUNCTION queue_return_email() RETURNS trigger AS $$
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status AND NEW.status IN ('APPROVED', 'REJECTED') AND NEW."reviewedAt" IS NOT NULL THEN
    INSERT INTO "EmailNotification" ("orderId", "kind", "eventAt") VALUES (NEW."orderId", CASE WHEN NEW.status = 'APPROVED' THEN 'RETURN_APPROVED' ELSE 'RETURN_REJECTED' END, NEW."reviewedAt") ON CONFLICT DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER return_email_after_update AFTER UPDATE ON "ReturnRequest" FOR EACH ROW EXECUTE FUNCTION queue_return_email();
