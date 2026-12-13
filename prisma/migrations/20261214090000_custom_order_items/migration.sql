-- Custom orders with several items: each item gets its own row and, once priced, its own answer and price.
CREATE TYPE "CustomOrderItemStatus" AS ENUM ('PENDING', 'FOUND', 'NOT_FOUND');

CREATE TABLE "ProductRequestItem" (
    "id" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "details" TEXT,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "status" "CustomOrderItemStatus" NOT NULL DEFAULT 'PENDING',
    "unitPrice" INTEGER,
    "productId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ProductRequestItem_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ProductRequestItem_requestId_position_key" ON "ProductRequestItem"("requestId", "position");
CREATE INDEX "ProductRequestItem_productId_idx" ON "ProductRequestItem"("productId");

ALTER TABLE "ProductRequestItem" ADD CONSTRAINT "ProductRequestItem_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "ProductRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ProductRequestItem" ADD CONSTRAINT "ProductRequestItem_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Every existing request becomes a one-item custom order. A priced or paid one keeps its price and hidden product;
-- one PackAM couldn't find is marked so.
INSERT INTO "ProductRequestItem" ("id", "requestId", "position", "name", "details", "quantity", "status", "unitPrice", "productId", "createdAt", "updatedAt")
SELECT
    'cri' || md5(r."id" || ':0'),
    r."id",
    0,
    r."requestedName",
    r."variant",
    r."quantity",
    CASE
        WHEN r."status" IN ('QUOTED', 'ORDERED') AND r."quotedUnitPrice" IS NOT NULL THEN 'FOUND'::"CustomOrderItemStatus"
        WHEN r."status" = 'UNAVAILABLE' THEN 'NOT_FOUND'::"CustomOrderItemStatus"
        ELSE 'PENDING'::"CustomOrderItemStatus"
    END,
    CASE WHEN r."status" IN ('QUOTED', 'ORDERED') THEN r."quotedUnitPrice" END,
    CASE WHEN r."status" IN ('QUOTED', 'ORDERED') THEN r."productId" END,
    r."createdAt",
    CURRENT_TIMESTAMP
FROM "ProductRequest" r;
