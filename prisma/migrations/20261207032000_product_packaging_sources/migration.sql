CREATE TABLE "ProductPackagingConversion" (
    "parentProductId" TEXT NOT NULL,
    "childProductId" TEXT NOT NULL,
    "quantity" DECIMAL(12,3) NOT NULL,

    CONSTRAINT "ProductPackagingConversion_pkey" PRIMARY KEY ("parentProductId")
);

INSERT INTO "ProductPackagingConversion" (
    "parentProductId",
    "childProductId",
    "quantity"
)
SELECT
    "id",
    "packagingChildProductId",
    "packagingChildQuantity"
FROM "Product"
WHERE "packagingChildProductId" IS NOT NULL;

CREATE INDEX "ProductPackagingConversion_childProductId_idx"
    ON "ProductPackagingConversion"("childProductId");

ALTER TABLE "ProductPackagingConversion"
    ADD CONSTRAINT "ProductPackagingConversion_parentProductId_fkey"
    FOREIGN KEY ("parentProductId") REFERENCES "Product"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ProductPackagingConversion"
    ADD CONSTRAINT "ProductPackagingConversion_childProductId_fkey"
    FOREIGN KEY ("childProductId") REFERENCES "Product"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Product"
    DROP CONSTRAINT "Product_packagingChildProductId_fkey";

DROP INDEX "Product_packagingChildProductId_key";
DROP INDEX "Product_packagingChildProductId_idx";

ALTER TABLE "Product"
    DROP COLUMN "packagingChildProductId",
    DROP COLUMN "packagingChildQuantity";
