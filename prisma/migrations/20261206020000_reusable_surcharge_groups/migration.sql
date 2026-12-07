CREATE TABLE "ProductSurchargeGroup" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ProductSurchargeGroup_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ProductSurchargeGroup_name_key"
ON "ProductSurchargeGroup"("name");
CREATE INDEX "ProductSurchargeGroup_active_name_idx"
ON "ProductSurchargeGroup"("active", "name");

CREATE TABLE "ProductSurchargeOption" (
  "id" TEXT NOT NULL,
  "priceSurcharge" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "position" INTEGER NOT NULL DEFAULT 0,
  "groupId" TEXT NOT NULL,
  "productId" TEXT NOT NULL,
  CONSTRAINT "ProductSurchargeOption_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ProductSurchargeOption_groupId_productId_key"
ON "ProductSurchargeOption"("groupId", "productId");
CREATE INDEX "ProductSurchargeOption_productId_idx"
ON "ProductSurchargeOption"("productId");

ALTER TABLE "ComboChoiceAlternative"
ADD COLUMN "priceAdjustment" DECIMAL(12,2) NOT NULL DEFAULT 0,
ADD COLUMN "surchargeGroupId" TEXT;

INSERT INTO "ProductSurchargeGroup" (
  "id",
  "name",
  "active",
  "updatedAt"
)
SELECT
  'migrated-additions-' || alternative."id",
  CONCAT(choice_group."name", ' — ', alternative."name", ' acréscimos (', alternative."id", ')'),
  true,
  CURRENT_TIMESTAMP
FROM "ComboChoiceAlternative" AS alternative
JOIN "ComboChoiceGroup" AS choice_group
  ON choice_group."id" = alternative."choiceGroupId";

INSERT INTO "ProductSurchargeOption" (
  "id",
  "priceSurcharge",
  "position",
  "groupId",
  "productId"
)
SELECT
  'migrated-addition-option-' || choice_option."id",
  0,
  choice_option."position",
  'migrated-additions-' || choice_option."alternativeId",
  choice_option."componentProductId"
FROM "ComboChoiceOption" AS choice_option;

UPDATE "ComboChoiceAlternative" AS alternative
SET "surchargeGroupId" = 'migrated-additions-' || alternative."id";

WITH combo_base_prices AS (
  SELECT
    choice_group."comboProductId",
    MIN(alternative."salePrice") AS "basePrice"
  FROM "ComboChoiceGroup" AS choice_group
  JOIN "ComboChoiceAlternative" AS alternative
    ON alternative."choiceGroupId" = choice_group."id"
  WHERE choice_group."kind" = 'PRICE_VARIANT'
  GROUP BY choice_group."comboProductId"
)
UPDATE "Product" AS product
SET "salePrice" = combo_base_prices."basePrice"
FROM combo_base_prices
WHERE product."id" = combo_base_prices."comboProductId";

UPDATE "ComboChoiceAlternative" AS alternative
SET "priceAdjustment" = CASE
  WHEN choice_group."kind" = 'PRICE_VARIANT'
    THEN alternative."salePrice" - product."salePrice"
  ELSE 0
END
FROM "ComboChoiceGroup" AS choice_group
JOIN "Product" AS product
  ON product."id" = choice_group."comboProductId"
WHERE alternative."choiceGroupId" = choice_group."id";

ALTER TABLE "ComboChoiceAlternative"
ALTER COLUMN "surchargeGroupId" SET NOT NULL;

CREATE INDEX "ComboChoiceAlternative_surchargeGroupId_idx"
ON "ComboChoiceAlternative"("surchargeGroupId");

CREATE TABLE "CompositionAlternative" (
  "id" TEXT NOT NULL,
  "priceAdjustment" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "position" INTEGER NOT NULL DEFAULT 0,
  "groupId" TEXT NOT NULL,
  "surchargeGroupId" TEXT NOT NULL,
  CONSTRAINT "CompositionAlternative_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "CompositionAlternative_groupId_surchargeGroupId_key"
ON "CompositionAlternative"("groupId", "surchargeGroupId");
CREATE INDEX "CompositionAlternative_groupId_idx"
ON "CompositionAlternative"("groupId");
CREATE INDEX "CompositionAlternative_surchargeGroupId_idx"
ON "CompositionAlternative"("surchargeGroupId");

CREATE TABLE "CompositionAlternativeOption" (
  "id" TEXT NOT NULL,
  "quantity" DECIMAL(12,3) NOT NULL,
  "position" INTEGER NOT NULL DEFAULT 0,
  "alternativeId" TEXT NOT NULL,
  "surchargeOptionId" TEXT NOT NULL,
  CONSTRAINT "CompositionAlternativeOption_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "CompositionAlternativeOption_alternativeId_surchargeOptionId_key"
ON "CompositionAlternativeOption"("alternativeId", "surchargeOptionId");
CREATE INDEX "CompositionAlternativeOption_surchargeOptionId_idx"
ON "CompositionAlternativeOption"("surchargeOptionId");

ALTER TABLE "ProductSurchargeOption"
ADD CONSTRAINT "ProductSurchargeOption_groupId_fkey"
FOREIGN KEY ("groupId") REFERENCES "ProductSurchargeGroup"("id")
ON DELETE CASCADE ON UPDATE CASCADE,
ADD CONSTRAINT "ProductSurchargeOption_productId_fkey"
FOREIGN KEY ("productId") REFERENCES "Product"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "ComboChoiceAlternative"
ADD CONSTRAINT "ComboChoiceAlternative_surchargeGroupId_fkey"
FOREIGN KEY ("surchargeGroupId") REFERENCES "ProductSurchargeGroup"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "CompositionAlternative"
ADD CONSTRAINT "CompositionAlternative_groupId_fkey"
FOREIGN KEY ("groupId") REFERENCES "CompositionGroup"("id")
ON DELETE CASCADE ON UPDATE CASCADE,
ADD CONSTRAINT "CompositionAlternative_surchargeGroupId_fkey"
FOREIGN KEY ("surchargeGroupId") REFERENCES "ProductSurchargeGroup"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "CompositionAlternativeOption"
ADD CONSTRAINT "CompositionAlternativeOption_alternativeId_fkey"
FOREIGN KEY ("alternativeId") REFERENCES "CompositionAlternative"("id")
ON DELETE CASCADE ON UPDATE CASCADE,
ADD CONSTRAINT "CompositionAlternativeOption_surchargeOptionId_fkey"
FOREIGN KEY ("surchargeOptionId") REFERENCES "ProductSurchargeOption"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

UPDATE "Product"
SET "isDraft" = true
WHERE "type" = 'COMBO'
  AND "name" = 'Combo Absolut Red Bull';
