CREATE TYPE "CompositionGroupKind" AS ENUM ('NORMAL', 'BASE');

ALTER TABLE "CompositionGroup"
ADD COLUMN "kind" "CompositionGroupKind" NOT NULL DEFAULT 'NORMAL';

ALTER TABLE "ComboChoiceGroup"
ADD COLUMN "salePrice" DECIMAL(12,2) NOT NULL DEFAULT 0,
ADD COLUMN "purchaseCost" DECIMAL(12,2) NOT NULL DEFAULT 0;

CREATE TABLE "FractionalVariation" (
    "id" TEXT NOT NULL,
    "selectionKey" TEXT NOT NULL,
    "selectedOptionIds" JSONB NOT NULL,
    "salePrice" DECIMAL(12,2) NOT NULL,
    "purchaseCost" DECIMAL(12,2) NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "productId" TEXT NOT NULL,

    CONSTRAINT "FractionalVariation_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "FractionalVariation_productId_selectionKey_key"
ON "FractionalVariation"("productId", "selectionKey");

CREATE INDEX "FractionalVariation_productId_idx"
ON "FractionalVariation"("productId");

ALTER TABLE "FractionalVariation"
ADD CONSTRAINT "FractionalVariation_productId_fkey"
FOREIGN KEY ("productId") REFERENCES "Product"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "SaleItem"
ADD COLUMN "unitCost" DECIMAL(12,2) NOT NULL DEFAULT 0,
ADD COLUMN "totalCost" DECIMAL(12,2) NOT NULL DEFAULT 0;

ALTER TABLE "SaleItemCompositionSelection"
ADD COLUMN "unitPrice" DECIMAL(12,2) NOT NULL DEFAULT 0,
ADD COLUMN "purchaseCost" DECIMAL(12,2) NOT NULL DEFAULT 0;
