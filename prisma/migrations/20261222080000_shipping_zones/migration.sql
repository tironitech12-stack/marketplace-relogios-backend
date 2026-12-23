CREATE TABLE "ShippingZone" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "sellerId" UUID NOT NULL,
  "cepStart" TEXT NOT NULL,
  "cepEnd" TEXT NOT NULL,
  "priceCents" INTEGER NOT NULL,
  "minDays" INTEGER NOT NULL,
  "maxDays" INTEGER NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ShippingZone_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "ShippingZone_sellerId_cepStart_cepEnd_idx" ON "ShippingZone"("sellerId", "cepStart", "cepEnd");
ALTER TABLE "ShippingZone" ADD CONSTRAINT "ShippingZone_sellerId_fkey" FOREIGN KEY ("sellerId") REFERENCES "SellerProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Order" ADD COLUMN "shippingMinDays" INTEGER;
ALTER TABLE "Order" ADD COLUMN "shippingMaxDays" INTEGER;
