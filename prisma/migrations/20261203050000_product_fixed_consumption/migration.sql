-- CreateTable
CREATE TABLE "ProductFixedConsumption" (
    "id" TEXT NOT NULL,
    "quantity" DECIMAL(12,3) NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "productId" TEXT NOT NULL,
    "componentProductId" TEXT NOT NULL,

    CONSTRAINT "ProductFixedConsumption_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ProductFixedConsumption_componentProductId_idx" ON "ProductFixedConsumption"("componentProductId");

-- CreateIndex
CREATE UNIQUE INDEX "ProductFixedConsumption_productId_componentProductId_key" ON "ProductFixedConsumption"("productId", "componentProductId");

-- AddForeignKey
ALTER TABLE "ProductFixedConsumption" ADD CONSTRAINT "ProductFixedConsumption_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductFixedConsumption" ADD CONSTRAINT "ProductFixedConsumption_componentProductId_fkey" FOREIGN KEY ("componentProductId") REFERENCES "Product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
