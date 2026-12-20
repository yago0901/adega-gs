-- CreateTable
CREATE TABLE "DeliveryDraft" (
    "id" TEXT NOT NULL,
    "customerId" TEXT,
    "customerName" TEXT,
    "customerPhone" TEXT,
    "selectedAddressId" TEXT,
    "temporaryAddress" JSONB,
    "items" JSONB NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DeliveryDraft_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "DeliveryDraft_createdAt_idx" ON "DeliveryDraft"("createdAt");

-- AddForeignKey
ALTER TABLE "DeliveryDraft" ADD CONSTRAINT "DeliveryDraft_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
