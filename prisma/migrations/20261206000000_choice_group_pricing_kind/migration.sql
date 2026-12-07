ALTER TYPE "CompositionGroupKind" ADD VALUE 'PRICE_VARIANT';
ALTER TYPE "CompositionGroupKind" ADD VALUE 'ADD_ON';

ALTER TABLE "CompositionGroup"
ADD COLUMN "pricingKey" TEXT NOT NULL DEFAULT '';

UPDATE "CompositionGroup"
SET "pricingKey" = "id";

CREATE UNIQUE INDEX "CompositionGroup_compositionId_pricingKey_key"
ON "CompositionGroup"("compositionId", "pricingKey");

CREATE TYPE "ComboChoiceGroupKind" AS ENUM ('PRICE_VARIANT', 'ADD_ON');

ALTER TABLE "ComboChoiceGroup"
ADD COLUMN "kind" "ComboChoiceGroupKind" NOT NULL DEFAULT 'PRICE_VARIANT';
