-- Custom orders: a student describes an item that isn't in the marketplace, PackAM finds it and sets a price, and the
-- student pays that price plus the delivery fee of the speed they choose.
--
-- Additive only: two enum values and five nullable columns on "ProductRequest". No existing row or behaviour changes;
-- code from before this migration keeps working.
--   * ProductRequestStatus.QUOTED: a price was set (quotedUnitPrice, quoteNote, quotedAt, quoteExpiresAt).
--   * ProductRequestStatus.ORDERED: paid; orderId is the order (unique: one custom order becomes at most one order).
--
-- Rollback (only while no request is QUOTED or ORDERED):
--   ALTER TABLE "ProductRequest" DROP COLUMN "quotedUnitPrice", DROP COLUMN "quoteNote", DROP COLUMN "quotedAt",
--     DROP COLUMN "quoteExpiresAt", DROP COLUMN "orderId";
--   (the enum values can stay; Postgres cannot drop them without recreating the type)
ALTER TYPE "ProductRequestStatus" ADD VALUE IF NOT EXISTS 'QUOTED';
ALTER TYPE "ProductRequestStatus" ADD VALUE IF NOT EXISTS 'ORDERED';

ALTER TABLE "ProductRequest"
  ADD COLUMN "quotedUnitPrice" INTEGER,
  ADD COLUMN "quoteNote" TEXT,
  ADD COLUMN "quotedAt" TIMESTAMP(3),
  ADD COLUMN "quoteExpiresAt" TIMESTAMP(3),
  ADD COLUMN "orderId" TEXT;

CREATE UNIQUE INDEX "ProductRequest_orderId_key" ON "ProductRequest"("orderId");

ALTER TABLE "ProductRequest"
  ADD CONSTRAINT "ProductRequest_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE SET NULL ON UPDATE CASCADE;
