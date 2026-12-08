-- DropIndex
DROP INDEX "CustomerVerification_identifier_value_key";

-- DropIndex
DROP INDEX "CustomerVerification_value_key";

-- DropIndex
DROP INDEX "Verification_identifier_value_key";

-- DropIndex
DROP INDEX "Verification_value_key";

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_TwoFactor" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "secret" TEXT NOT NULL,
    "backupCodes" TEXT NOT NULL,
    "verified" BOOLEAN NOT NULL DEFAULT true,
    "failedVerificationCount" INTEGER NOT NULL DEFAULT 0,
    "lockedUntil" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "TwoFactor_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_TwoFactor" ("backupCodes", "createdAt", "id", "secret", "updatedAt", "userId") SELECT "backupCodes", "createdAt", "id", "secret", "updatedAt", "userId" FROM "TwoFactor";
DROP TABLE "TwoFactor";
ALTER TABLE "new_TwoFactor" RENAME TO "TwoFactor";
CREATE UNIQUE INDEX "TwoFactor_userId_key" ON "TwoFactor"("userId");
CREATE INDEX "TwoFactor_userId_idx" ON "TwoFactor"("userId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE INDEX "CustomerVerification_identifier_idx" ON "CustomerVerification"("identifier");

-- CreateIndex
CREATE INDEX "Verification_identifier_idx" ON "Verification"("identifier");
