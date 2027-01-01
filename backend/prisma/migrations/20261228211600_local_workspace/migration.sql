BEGIN TRANSACTION;
-- AlterTable
ALTER TABLE "ProductClassification" ADD COLUMN "productType" TEXT;
ALTER TABLE "ProductClassification" ADD COLUMN "promotional" BOOLEAN;
ALTER TABLE "ProductClassification" ADD COLUMN "variant" TEXT;

-- CreateTable
CREATE TABLE "ImportReceipt" (
    "digest" TEXT NOT NULL PRIMARY KEY,
    "orderId" TEXT NOT NULL,
    "importedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ImportReceipt_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ClassificationJob" (
    "productId" TEXT NOT NULL PRIMARY KEY,
    "state" TEXT NOT NULL DEFAULT 'WAITING' CHECK (state IN ('WAITING','RUNNING','FAILED','DONE')),
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "bypassCache" BOOLEAN NOT NULL DEFAULT false,
    "error" TEXT,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "ClassificationJob_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ClassificationCache" (
    "key" TEXT NOT NULL PRIMARY KEY,
    "result" TEXT NOT NULL,
    "updatedAt" DATETIME NOT NULL
);

ALTER TABLE "SyncRun" ADD COLUMN "cancelled" BOOLEAN NOT NULL DEFAULT false CHECK ("cancelled" IN (0,1));

-- CreateIndex
CREATE INDEX "ImportReceipt_orderId_idx" ON "ImportReceipt"("orderId");

-- CreateIndex
CREATE INDEX "ClassificationJob_state_updatedAt_idx" ON "ClassificationJob"("state", "updatedAt");

COMMIT;
