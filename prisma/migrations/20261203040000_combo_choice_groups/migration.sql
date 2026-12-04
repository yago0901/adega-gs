-- CreateTable
CREATE TABLE "ComboChoiceGroup" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "minSelections" INTEGER NOT NULL DEFAULT 1,
    "maxSelections" INTEGER NOT NULL DEFAULT 1,
    "position" INTEGER NOT NULL DEFAULT 0,
    "comboProductId" TEXT NOT NULL,

    CONSTRAINT "ComboChoiceGroup_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ComboChoiceOption" (
    "id" TEXT NOT NULL,
    "quantity" DECIMAL(12,3) NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "groupId" TEXT NOT NULL,
    "componentProductId" TEXT NOT NULL,

    CONSTRAINT "ComboChoiceOption_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ComboChoiceGroup_comboProductId_idx" ON "ComboChoiceGroup"("comboProductId");

-- CreateIndex
CREATE INDEX "ComboChoiceOption_componentProductId_idx" ON "ComboChoiceOption"("componentProductId");

-- CreateIndex
CREATE UNIQUE INDEX "ComboChoiceOption_groupId_componentProductId_key" ON "ComboChoiceOption"("groupId", "componentProductId");

-- AddForeignKey
ALTER TABLE "ComboChoiceGroup" ADD CONSTRAINT "ComboChoiceGroup_comboProductId_fkey" FOREIGN KEY ("comboProductId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ComboChoiceOption" ADD CONSTRAINT "ComboChoiceOption_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "ComboChoiceGroup"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ComboChoiceOption" ADD CONSTRAINT "ComboChoiceOption_componentProductId_fkey" FOREIGN KEY ("componentProductId") REFERENCES "Product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
