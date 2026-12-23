CREATE TYPE "DeliveryIssueStatus" AS ENUM ('WAITING_SELLER', 'WAITING_BUYER', 'RESOLVED');

CREATE TABLE "DeliveryIssue" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "orderId" UUID NOT NULL,
  "status" "DeliveryIssueStatus" NOT NULL DEFAULT 'WAITING_SELLER',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  "resolvedAt" TIMESTAMP(3),
  CONSTRAINT "DeliveryIssue_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "DeliveryIssue_orderId_key" ON "DeliveryIssue"("orderId");
CREATE INDEX "DeliveryIssue_status_updatedAt_idx" ON "DeliveryIssue"("status", "updatedAt");
ALTER TABLE "DeliveryIssue" ADD CONSTRAINT "DeliveryIssue_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "DeliveryIssueMessage" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "issueId" UUID NOT NULL,
  "authorId" UUID NOT NULL,
  "authorRole" "Role" NOT NULL,
  "body" VARCHAR(1500) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "DeliveryIssueMessage_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "DeliveryIssueMessage_issueId_createdAt_idx" ON "DeliveryIssueMessage"("issueId", "createdAt");
ALTER TABLE "DeliveryIssueMessage" ADD CONSTRAINT "DeliveryIssueMessage_issueId_fkey" FOREIGN KEY ("issueId") REFERENCES "DeliveryIssue"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- As tabelas são acessadas apenas pela API Nest com a conexão de servidor.
ALTER TABLE "DeliveryIssue" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "DeliveryIssueMessage" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ShippingZone" ENABLE ROW LEVEL SECURITY;
