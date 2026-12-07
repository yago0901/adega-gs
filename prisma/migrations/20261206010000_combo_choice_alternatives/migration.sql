ALTER TABLE "ComboChoiceGroup" RENAME TO "ComboChoiceAlternative";
ALTER TABLE "ComboChoiceAlternative"
RENAME CONSTRAINT "ComboChoiceGroup_pkey" TO "ComboChoiceAlternative_pkey";

ALTER TABLE "ComboChoiceOption" RENAME COLUMN "groupId" TO "alternativeId";
ALTER TABLE "ComboChoiceOption"
RENAME CONSTRAINT "ComboChoiceOption_groupId_fkey"
TO "ComboChoiceOption_alternativeId_fkey";
ALTER INDEX "ComboChoiceOption_groupId_componentProductId_key"
RENAME TO "ComboChoiceOption_alternativeId_componentProductId_key";

DROP INDEX "ComboChoiceGroup_comboProductId_idx";
ALTER TABLE "ComboChoiceAlternative"
DROP CONSTRAINT "ComboChoiceGroup_comboProductId_fkey";

CREATE TABLE "ComboChoiceGroup" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "kind" "ComboChoiceGroupKind" NOT NULL,
  "position" INTEGER NOT NULL DEFAULT 0,
  "comboProductId" TEXT NOT NULL,
  CONSTRAINT "ComboChoiceGroup_pkey" PRIMARY KEY ("id")
);

WITH price_groups AS (
  SELECT DISTINCT ON ("comboProductId")
    "comboProductId",
    "name",
    "kind",
    "position"
  FROM "ComboChoiceAlternative"
  WHERE "kind" = 'PRICE_VARIANT'
  ORDER BY "comboProductId", "position", "id"
)
INSERT INTO "ComboChoiceGroup" ("id", "name", "kind", "position", "comboProductId")
SELECT
  'choice-price-' || "comboProductId",
  "name",
  "kind",
  "position",
  "comboProductId"
FROM price_groups
UNION ALL
SELECT
  'choice-addon-' || "id",
  "name",
  "kind",
  "position",
  "comboProductId"
FROM "ComboChoiceAlternative"
WHERE "kind" = 'ADD_ON';

ALTER TABLE "ComboChoiceAlternative" ADD COLUMN "choiceGroupId" TEXT;
WITH ordered_alternatives AS (
  SELECT
    "id",
    "kind",
    "comboProductId",
    ROW_NUMBER() OVER (
      PARTITION BY "comboProductId", "kind"
      ORDER BY "position", "id"
    ) AS alternative_number
  FROM "ComboChoiceAlternative"
)
UPDATE "ComboChoiceAlternative" AS alternative
SET
  "choiceGroupId" = CASE
    WHEN ordered."kind" = 'PRICE_VARIANT'
      THEN 'choice-price-' || ordered."comboProductId"
    ELSE 'choice-addon-' || ordered."id"
  END,
  "name" = CASE
    WHEN ordered."kind" = 'PRICE_VARIANT'
      THEN 'Alternativa ' || ordered."alternative_number"
    ELSE 'Opções'
  END
FROM ordered_alternatives AS ordered
WHERE alternative."id" = ordered."id";
ALTER TABLE "ComboChoiceAlternative"
ALTER COLUMN "choiceGroupId" SET NOT NULL;

ALTER TABLE "ComboChoiceAlternative"
DROP COLUMN "comboProductId",
DROP COLUMN "kind";

CREATE INDEX "ComboChoiceGroup_comboProductId_idx"
ON "ComboChoiceGroup"("comboProductId");
CREATE INDEX "ComboChoiceAlternative_choiceGroupId_idx"
ON "ComboChoiceAlternative"("choiceGroupId");

ALTER TABLE "ComboChoiceGroup"
ADD CONSTRAINT "ComboChoiceGroup_comboProductId_fkey"
FOREIGN KEY ("comboProductId") REFERENCES "Product"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ComboChoiceAlternative"
ADD CONSTRAINT "ComboChoiceAlternative_choiceGroupId_fkey"
FOREIGN KEY ("choiceGroupId") REFERENCES "ComboChoiceGroup"("id")
ON DELETE CASCADE ON UPDATE CASCADE;
