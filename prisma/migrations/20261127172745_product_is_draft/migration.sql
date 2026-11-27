-- AlterTable
ALTER TABLE "Product" ADD COLUMN     "isDraft" BOOLEAN NOT NULL DEFAULT false;

-- CreateIndex
CREATE INDEX "Product_isDraft_active_idx" ON "Product"("isDraft", "active");
