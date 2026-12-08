-- DropIndex
DROP INDEX "Account_accountId_key";

-- DropIndex
DROP INDEX "CustomerAccount_accountId_key";

-- AlterTable
ALTER TABLE "Customer" ADD COLUMN "image" TEXT;
