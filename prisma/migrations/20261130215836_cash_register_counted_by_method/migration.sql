-- AlterTable
ALTER TABLE "CashRegister" ADD COLUMN     "countedCash" DECIMAL(12,2),
ADD COLUMN     "countedCreditCard" DECIMAL(12,2),
ADD COLUMN     "countedDebitCard" DECIMAL(12,2),
ADD COLUMN     "countedPix" DECIMAL(12,2);
