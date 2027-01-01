-- Prisma relations plus SQLite checks for enum domains, integer precision and evidence.
BEGIN TRANSACTION;

-- CreateTable
CREATE TABLE "Merchant" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "code" TEXT NOT NULL,
    "displayName" TEXT NOT NULL,
    "websiteUrl" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true CHECK ("enabled" IN (0, 1)),
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "Order" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "merchantId" TEXT NOT NULL,
    "externalOrderId" TEXT NOT NULL,
    "externalReference" TEXT,
    "sourceUrl" TEXT CHECK ("sourceUrl" LIKE 'https://%' AND "sourceUrl" NOT GLOB '*[?#@]*'),
    "placedAt" DATETIME NOT NULL,
    "sourceTimezone" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'UNKNOWN' CHECK ("status" IN ('UNKNOWN', 'PLACED', 'CONFIRMED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED')),
    "fulfilmentStatus" TEXT NOT NULL DEFAULT 'UNKNOWN' CHECK ("fulfilmentStatus" IN ('UNKNOWN', 'PENDING', 'PARTIAL', 'DELIVERED', 'OUT_OF_STOCK', 'CANCELLED')),
    "currency" TEXT NOT NULL DEFAULT 'INR' CHECK ("currency" = 'INR'),
    "listedPaise" BIGINT CHECK ("listedPaise" IS NULL OR (typeof("listedPaise") = 'integer' AND "listedPaise" >= 0)),
    "sourceMerchandisePaise" BIGINT CHECK ("sourceMerchandisePaise" IS NULL OR (typeof("sourceMerchandisePaise") = 'integer' AND "sourceMerchandisePaise" >= 0)),
    "sourceDeliveredPaise" BIGINT CHECK ("sourceDeliveredPaise" IS NULL OR (typeof("sourceDeliveredPaise") = 'integer' AND "sourceDeliveredPaise" >= 0)),
    "sourceDiscountsPaise" BIGINT CHECK ("sourceDiscountsPaise" IS NULL OR (typeof("sourceDiscountsPaise") = 'integer' AND "sourceDiscountsPaise" >= 0)),
    "sourceChargesPaise" BIGINT CHECK ("sourceChargesPaise" IS NULL OR (typeof("sourceChargesPaise") = 'integer' AND "sourceChargesPaise" >= 0)),
    "merchandiseSubtotalPaise" BIGINT CHECK ("merchandiseSubtotalPaise" IS NULL OR (typeof("merchandiseSubtotalPaise") = 'integer' AND "merchandiseSubtotalPaise" >= 0)),
    "deliveredMerchandisePaise" BIGINT CHECK ("deliveredMerchandisePaise" IS NULL OR (typeof("deliveredMerchandisePaise") = 'integer' AND "deliveredMerchandisePaise" >= 0)),
    "totalDiscountsPaise" BIGINT CHECK ("totalDiscountsPaise" IS NULL OR (typeof("totalDiscountsPaise") = 'integer' AND "totalDiscountsPaise" >= 0)),
    "additionalChargesPaise" BIGINT CHECK ("additionalChargesPaise" IS NULL OR (typeof("additionalChargesPaise") = 'integer' AND "additionalChargesPaise" >= 0)),
    "confirmedPaidPaise" BIGINT CHECK ("confirmedPaidPaise" IS NULL OR (typeof("confirmedPaidPaise") = 'integer' AND "confirmedPaidPaise" >= 0)),
    "expectedRefundPaise" BIGINT CHECK ("expectedRefundPaise" IS NULL OR (typeof("expectedRefundPaise") = 'integer' AND "expectedRefundPaise" >= 0)),
    "confirmedRefundedPaise" BIGINT CHECK ("confirmedRefundedPaise" IS NULL OR (typeof("confirmedRefundedPaise") = 'integer' AND "confirmedRefundedPaise" >= 0)),
    "reconciliationStatus" TEXT NOT NULL DEFAULT 'UNKNOWN' CHECK ("reconciliationStatus" IN ('UNKNOWN', 'MATCHED', 'REVIEW')),
    "snapshotComplete" BOOLEAN NOT NULL DEFAULT false CHECK ("snapshotComplete" IN (0, 1)),
    "firstImportedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSyncedAt" DATETIME NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Order_merchantId_fkey" FOREIGN KEY ("merchantId") REFERENCES "Merchant" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Shipment" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "orderId" TEXT NOT NULL,
    "externalShipmentId" TEXT,
    "sequence" INTEGER NOT NULL CHECK ("sequence" IS NULL OR (typeof("sequence") = 'integer' AND "sequence" > 0)),
    "status" TEXT NOT NULL DEFAULT 'UNKNOWN' CHECK ("status" IN ('UNKNOWN', 'PENDING', 'IN_TRANSIT', 'DELIVERED', 'PARTIAL', 'CANCELLED')),
    "deliveryType" TEXT,
    "deliveredAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Shipment_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "OrderItem" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "orderId" TEXT NOT NULL,
    "merchantId" TEXT NOT NULL,
    "shipmentId" TEXT,
    "productId" TEXT NOT NULL,
    "sourceKey" TEXT NOT NULL,
    "externalLineId" TEXT,
    "productName" TEXT NOT NULL,
    "packText" TEXT,
    "quantityText" TEXT,
    "packsOrdered" INTEGER CHECK ("packsOrdered" IS NULL OR (typeof("packsOrdered") = 'integer' AND "packsOrdered" >= 0)),
    "packsDelivered" INTEGER CHECK ("packsDelivered" IS NULL OR (typeof("packsDelivered") = 'integer' AND "packsDelivered" >= 0)),
    "packsRefunded" INTEGER CHECK ("packsRefunded" IS NULL OR (typeof("packsRefunded") = 'integer' AND "packsRefunded" >= 0)),
    "unitMrpPaise" BIGINT CHECK ("unitMrpPaise" IS NULL OR (typeof("unitMrpPaise") = 'integer' AND "unitMrpPaise" >= 0)),
    "lineMrpPaise" BIGINT CHECK ("lineMrpPaise" IS NULL OR (typeof("lineMrpPaise") = 'integer' AND "lineMrpPaise" >= 0)),
    "unitPricePaise" BIGINT CHECK ("unitPricePaise" IS NULL OR (typeof("unitPricePaise") = 'integer' AND "unitPricePaise" >= 0)),
    "linePurchasePaise" BIGINT CHECK ("linePurchasePaise" IS NULL OR (typeof("linePurchasePaise") = 'integer' AND "linePurchasePaise" >= 0)),
    "deliveredLinePaise" BIGINT CHECK ("deliveredLinePaise" IS NULL OR (typeof("deliveredLinePaise") = 'integer' AND "deliveredLinePaise" >= 0)),
    "discountPaise" BIGINT CHECK ("discountPaise" IS NULL OR (typeof("discountPaise") = 'integer' AND "discountPaise" >= 0)),
    "fulfilmentStatus" TEXT NOT NULL DEFAULT 'UNKNOWN' CHECK ("fulfilmentStatus" IN ('UNKNOWN', 'PENDING', 'PARTIAL', 'DELIVERED', 'OUT_OF_STOCK', 'CANCELLED')),
    "isPromotional" BOOLEAN NOT NULL DEFAULT false CHECK ("isPromotional" IN (0, 1)),
    "isFree" BOOLEAN NOT NULL DEFAULT false CHECK ("isFree" IN (0, 1)),
    "isFlyer" BOOLEAN NOT NULL DEFAULT false CHECK ("isFlyer" IN (0, 1)),
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CHECK ("packsDelivered" <= "packsOrdered"),
    CHECK ("packsRefunded" <= "packsOrdered"),
    CONSTRAINT "OrderItem_merchantId_orderId_fkey" FOREIGN KEY ("merchantId", "orderId") REFERENCES "Order" ("merchantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "OrderItem_orderId_shipmentId_fkey" FOREIGN KEY ("orderId", "shipmentId") REFERENCES "Shipment" ("orderId", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "OrderItem_merchantId_productId_fkey" FOREIGN KEY ("merchantId", "productId") REFERENCES "Product" ("merchantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Product" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "merchantId" TEXT NOT NULL,
    "externalProductId" TEXT,
    "fallbackKey" TEXT NOT NULL,
    "originalName" TEXT NOT NULL,
    "normalisedName" TEXT NOT NULL,
    "brandId" TEXT,
    "familyId" TEXT,
    "currentClassificationId" TEXT,
    "variant" TEXT,
    "packText" TEXT,
    "packQuantityMicros" BIGINT CHECK ("packQuantityMicros" IS NULL OR (typeof("packQuantityMicros") = 'integer' AND "packQuantityMicros" > 0)),
    "unit" TEXT CHECK ("unit" IN ('G', 'KG', 'ML', 'L', 'PCS')),
    "dimension" TEXT CHECK ("dimension" IN ('WEIGHT', 'VOLUME', 'COUNT')),
    "imageUrl" TEXT CHECK ("imageUrl" LIKE 'https://%' AND "imageUrl" NOT GLOB '*[?#@]*'),
    "productUrl" TEXT CHECK ("productUrl" LIKE 'https://%' AND "productUrl" NOT GLOB '*[?#@]*'),
    "isPromotional" BOOLEAN NOT NULL DEFAULT false CHECK ("isPromotional" IN (0, 1)),
    "firstSeenAt" DATETIME NOT NULL,
    "lastSeenAt" DATETIME NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CHECK (("packQuantityMicros" IS NULL AND "unit" IS NULL AND "dimension" IS NULL)
        OR ("packQuantityMicros" IS NOT NULL AND "unit" IS NOT NULL AND "dimension" IS NOT NULL AND
            (("unit" = 'G' AND "dimension" = 'WEIGHT') OR ("unit" = 'ML' AND "dimension" = 'VOLUME') OR ("unit" = 'PCS' AND "dimension" = 'COUNT')))),
    CHECK ("familyId" IS NULL OR "currentClassificationId" IS NOT NULL),
    CONSTRAINT "Product_merchantId_fkey" FOREIGN KEY ("merchantId") REFERENCES "Merchant" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Product_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Product_familyId_fkey" FOREIGN KEY ("familyId") REFERENCES "ProductFamily" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Product_currentClassificationId_fkey" FOREIGN KEY ("currentClassificationId") REFERENCES "ProductClassification" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ProductFamily" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "code" TEXT NOT NULL,
    "displayName" TEXT NOT NULL,
    "categoryId" TEXT NOT NULL,
    "description" TEXT,
    "preferredUnit" TEXT CHECK ("preferredUnit" IN ('G', 'KG', 'ML', 'L', 'PCS')),
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "ProductFamily_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "Category" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Brand" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "displayName" TEXT NOT NULL,
    "normalisedName" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "Category" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "code" TEXT NOT NULL,
    "displayName" TEXT NOT NULL,
    "description" TEXT,
    "icon" TEXT NOT NULL,
    "colour" TEXT NOT NULL,
    "parentId" TEXT CHECK ("parentId" <> "id"),
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true CHECK ("active" IN (0, 1)),
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Category_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "Category" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "OrderAdjustment" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "orderId" TEXT NOT NULL,
    "orderItemId" TEXT,
    "type" TEXT NOT NULL CHECK ("type" IN ('MRP_DISCOUNT', 'COUPON_DISCOUNT', 'DELIVERY_FEE', 'HANDLING_FEE', 'PLATFORM_FEE', 'SMALL_ORDER_FEE', 'RAIN_FEE', 'TAX', 'PACKAGING_FEE', 'CONVENIENCE_FEE', 'REWARD_REDEMPTION', 'DELIVERY_FEE_WAIVER', 'HANDLING_FEE_WAIVER', 'OTHER')),
    "description" TEXT,
    "amountPaise" BIGINT CHECK ("amountPaise" IS NULL OR (typeof("amountPaise") = 'integer')),
    "includedInMerchandise" BOOLEAN CHECK ("includedInMerchandise" IN (0, 1)),
    "includedInOrderTotal" BOOLEAN CHECK ("includedInOrderTotal" IN (0, 1)),
    "sourceKey" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CHECK ("type" = 'OTHER' OR CASE WHEN "type" IN ('MRP_DISCOUNT','COUPON_DISCOUNT','REWARD_REDEMPTION','DELIVERY_FEE_WAIVER','HANDLING_FEE_WAIVER')
        THEN "amountPaise" <= 0 ELSE "amountPaise" >= 0 END),
    CONSTRAINT "OrderAdjustment_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "OrderAdjustment_orderId_orderItemId_fkey" FOREIGN KEY ("orderId", "orderItemId") REFERENCES "OrderItem" ("orderId", "id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Payment" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "orderId" TEXT NOT NULL,
    "externalPaymentId" TEXT,
    "sourceKey" TEXT NOT NULL,
    "provider" TEXT,
    "method" TEXT NOT NULL DEFAULT 'UNKNOWN' CHECK ("method" IN ('UNKNOWN', 'UPI', 'CARD', 'CASH', 'WALLET', 'NET_BANKING', 'OTHER')),
    "amountPaise" BIGINT CHECK ("amountPaise" IS NULL OR (typeof("amountPaise") = 'integer' AND "amountPaise" >= 0)),
    "currency" TEXT NOT NULL DEFAULT 'INR' CHECK ("currency" = 'INR'),
    "paidAt" DATETIME,
    "status" TEXT NOT NULL DEFAULT 'UNKNOWN' CHECK ("status" IN ('UNKNOWN', 'PENDING', 'CONFIRMED', 'FAILED', 'CANCELLED')),
    "source" TEXT NOT NULL CHECK ("source" IN ('UNKNOWN', 'MERCHANT_ORDER', 'MERCHANT_RECEIPT', 'PAYMENT_PROVIDER', 'BANK_STATEMENT')),
    "reconciliationStatus" TEXT NOT NULL DEFAULT 'UNKNOWN' CHECK ("reconciliationStatus" IN ('UNKNOWN', 'MATCHED', 'REVIEW')),
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CHECK ("status" <> 'CONFIRMED' OR ("amountPaise" IS NOT NULL AND "source" IN ('MERCHANT_RECEIPT', 'PAYMENT_PROVIDER', 'BANK_STATEMENT'))),
    CONSTRAINT "Payment_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Refund" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "orderId" TEXT NOT NULL,
    "orderItemId" TEXT,
    "externalRefundId" TEXT,
    "sourceKey" TEXT NOT NULL,
    "expectedPaise" BIGINT CHECK ("expectedPaise" IS NULL OR (typeof("expectedPaise") = 'integer' AND "expectedPaise" >= 0)),
    "confirmedPaise" BIGINT CHECK ("confirmedPaise" IS NULL OR (typeof("confirmedPaise") = 'integer' AND "confirmedPaise" >= 0)),
    "status" TEXT NOT NULL DEFAULT 'UNKNOWN' CHECK ("status" IN ('UNKNOWN', 'EXPECTED', 'INITIATED', 'PROCESSING', 'COMPLETED', 'FAILED')),
    "reason" TEXT,
    "initiatedAt" DATETIME,
    "completedAt" DATETIME,
    "source" TEXT NOT NULL CHECK ("source" IN ('UNKNOWN', 'MERCHANT_ORDER', 'MERCHANT_RECEIPT', 'PAYMENT_PROVIDER', 'BANK_STATEMENT')),
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CHECK ("status" = 'COMPLETED' OR ("confirmedPaise" IS NULL AND "completedAt" IS NULL)),
    CHECK ("status" <> 'COMPLETED' OR "source" <> 'UNKNOWN'),
    CONSTRAINT "Refund_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Refund_orderId_orderItemId_fkey" FOREIGN KEY ("orderId", "orderItemId") REFERENCES "OrderItem" ("orderId", "id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "RewardTransaction" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "merchantId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "direction" TEXT NOT NULL CHECK ("direction" IN ('EARNED', 'REDEEMED')),
    "quantityMicros" BIGINT NOT NULL CHECK ("quantityMicros" IS NULL OR (typeof("quantityMicros") = 'integer' AND "quantityMicros" > 0)),
    "equivalentPaise" BIGINT CHECK ("equivalentPaise" IS NULL OR (typeof("equivalentPaise") = 'integer' AND "equivalentPaise" >= 0)),
    "sourceKey" TEXT NOT NULL,
    "transactedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "RewardTransaction_merchantId_fkey" FOREIGN KEY ("merchantId") REFERENCES "Merchant" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "RewardTransaction_merchantId_orderId_fkey" FOREIGN KEY ("merchantId", "orderId") REFERENCES "Order" ("merchantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ProductClassification" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "productId" TEXT NOT NULL,
    "categoryId" TEXT NOT NULL,
    "familyId" TEXT,
    "brandId" TEXT,
    "source" TEXT NOT NULL CHECK ("source" IN ('MANUAL', 'AI')),
    "modelName" TEXT,
    "confidence" REAL CHECK ("confidence" BETWEEN 0 AND 1),
    "manualOverride" BOOLEAN NOT NULL CHECK ("manualOverride" IN (0, 1)),
    "classifiedAt" DATETIME NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CHECK ("manualOverride" = ("source" = 'MANUAL')),
    CHECK ("source" = 'AI' OR ("modelName" IS NULL AND "confidence" IS NULL)),
    CONSTRAINT "ProductClassification_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "ProductClassification_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "Category" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "ProductClassification_familyId_categoryId_fkey" FOREIGN KEY ("familyId", "categoryId") REFERENCES "ProductFamily" ("id", "categoryId") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "ProductClassification_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "SyncRun" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "merchantId" TEXT NOT NULL,
    "startedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" DATETIME,
    "requestedCutoff" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'RUNNING' CHECK ("status" IN ('RUNNING', 'COMPLETED', 'PARTIAL', 'FAILED')),
    "ordersDiscovered" INTEGER NOT NULL DEFAULT 0 CHECK ("ordersDiscovered" IS NULL OR (typeof("ordersDiscovered") = 'integer' AND "ordersDiscovered" >= 0)),
    "ordersImported" INTEGER NOT NULL DEFAULT 0 CHECK ("ordersImported" IS NULL OR (typeof("ordersImported") = 'integer' AND "ordersImported" >= 0)),
    "ordersUpdated" INTEGER NOT NULL DEFAULT 0 CHECK ("ordersUpdated" IS NULL OR (typeof("ordersUpdated") = 'integer' AND "ordersUpdated" >= 0)),
    "ordersSkipped" INTEGER NOT NULL DEFAULT 0 CHECK ("ordersSkipped" IS NULL OR (typeof("ordersSkipped") = 'integer' AND "ordersSkipped" >= 0)),
    "ordersFailed" INTEGER NOT NULL DEFAULT 0 CHECK ("ordersFailed" IS NULL OR (typeof("ordersFailed") = 'integer' AND "ordersFailed" >= 0)),
    "productsDiscovered" INTEGER NOT NULL DEFAULT 0 CHECK ("productsDiscovered" IS NULL OR (typeof("productsDiscovered") = 'integer' AND "productsDiscovered" >= 0)),
    "productsAwaitingClassification" INTEGER NOT NULL DEFAULT 0 CHECK ("productsAwaitingClassification" IS NULL OR (typeof("productsAwaitingClassification") = 'integer' AND "productsAwaitingClassification" >= 0)),
    "errorSummary" TEXT,
    CONSTRAINT "SyncRun_merchantId_fkey" FOREIGN KEY ("merchantId") REFERENCES "Merchant" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "SyncIssue" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "merchantId" TEXT NOT NULL,
    "syncRunId" TEXT NOT NULL,
    "orderId" TEXT,
    "type" TEXT NOT NULL CHECK ("type" IN ('INCOMPLETE_SNAPSHOT', 'IDENTITY_CONFLICT', 'INVALID_SOURCE', 'RECONCILIATION', 'PERSISTENCE_ERROR', 'SOURCE_UNAVAILABLE')),
    "severity" TEXT NOT NULL CHECK ("severity" IN ('INFO', 'WARNING', 'ERROR')),
    "description" TEXT NOT NULL,
    "resolution" TEXT NOT NULL DEFAULT 'OPEN' CHECK ("resolution" IN ('OPEN', 'RESOLVED')),
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolvedAt" DATETIME,
    CHECK (("resolution" = 'RESOLVED') = ("resolvedAt" IS NOT NULL)),
    CONSTRAINT "SyncIssue_merchantId_syncRunId_fkey" FOREIGN KEY ("merchantId", "syncRunId") REFERENCES "SyncRun" ("merchantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "SyncIssue_merchantId_orderId_fkey" FOREIGN KEY ("merchantId", "orderId") REFERENCES "Order" ("merchantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "Merchant_code_key" ON "Merchant"("code");

-- CreateIndex
CREATE INDEX "Order_placedAt_idx" ON "Order"("placedAt");

-- CreateIndex
CREATE INDEX "Order_merchantId_placedAt_idx" ON "Order"("merchantId", "placedAt");

-- CreateIndex
CREATE INDEX "Order_status_placedAt_idx" ON "Order"("status", "placedAt");

-- CreateIndex
CREATE INDEX "Order_reconciliationStatus_idx" ON "Order"("reconciliationStatus");

-- CreateIndex
CREATE UNIQUE INDEX "Order_merchantId_externalOrderId_key" ON "Order"("merchantId", "externalOrderId");

-- CreateIndex
CREATE UNIQUE INDEX "Order_merchantId_id_key" ON "Order"("merchantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Shipment_orderId_sequence_key" ON "Shipment"("orderId", "sequence");

-- CreateIndex
CREATE UNIQUE INDEX "Shipment_orderId_externalShipmentId_key" ON "Shipment"("orderId", "externalShipmentId");

-- CreateIndex
CREATE UNIQUE INDEX "Shipment_orderId_id_key" ON "Shipment"("orderId", "id");

-- CreateIndex
CREATE INDEX "OrderItem_productId_orderId_idx" ON "OrderItem"("productId", "orderId");

-- CreateIndex
CREATE INDEX "OrderItem_shipmentId_idx" ON "OrderItem"("shipmentId");

-- CreateIndex
CREATE UNIQUE INDEX "OrderItem_orderId_sourceKey_key" ON "OrderItem"("orderId", "sourceKey");

-- CreateIndex
CREATE UNIQUE INDEX "OrderItem_orderId_externalLineId_key" ON "OrderItem"("orderId", "externalLineId");

-- CreateIndex
CREATE UNIQUE INDEX "OrderItem_orderId_id_key" ON "OrderItem"("orderId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Product_currentClassificationId_key" ON "Product"("currentClassificationId");

-- CreateIndex
CREATE INDEX "Product_familyId_idx" ON "Product"("familyId");

-- CreateIndex
CREATE INDEX "Product_brandId_idx" ON "Product"("brandId");

-- CreateIndex
CREATE INDEX "Product_merchantId_currentClassificationId_idx" ON "Product"("merchantId", "currentClassificationId");

-- CreateIndex
CREATE UNIQUE INDEX "Product_merchantId_externalProductId_key" ON "Product"("merchantId", "externalProductId");

-- CreateIndex
CREATE UNIQUE INDEX "Product_merchantId_fallbackKey_key" ON "Product"("merchantId", "fallbackKey");

-- CreateIndex
CREATE UNIQUE INDEX "Product_merchantId_id_key" ON "Product"("merchantId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "ProductFamily_code_key" ON "ProductFamily"("code");

-- CreateIndex
CREATE INDEX "ProductFamily_categoryId_idx" ON "ProductFamily"("categoryId");

-- CreateIndex
CREATE UNIQUE INDEX "ProductFamily_id_categoryId_key" ON "ProductFamily"("id", "categoryId");

-- CreateIndex
CREATE UNIQUE INDEX "Brand_normalisedName_key" ON "Brand"("normalisedName");

-- CreateIndex
CREATE UNIQUE INDEX "Category_code_key" ON "Category"("code");

-- CreateIndex
CREATE INDEX "Category_parentId_sortOrder_idx" ON "Category"("parentId", "sortOrder");

-- CreateIndex
CREATE INDEX "OrderAdjustment_orderItemId_idx" ON "OrderAdjustment"("orderItemId");

-- CreateIndex
CREATE UNIQUE INDEX "OrderAdjustment_orderId_sourceKey_key" ON "OrderAdjustment"("orderId", "sourceKey");

-- CreateIndex
CREATE INDEX "Payment_reconciliationStatus_idx" ON "Payment"("reconciliationStatus");

-- CreateIndex
CREATE UNIQUE INDEX "Payment_orderId_externalPaymentId_key" ON "Payment"("orderId", "externalPaymentId");

-- CreateIndex
CREATE UNIQUE INDEX "Payment_orderId_sourceKey_key" ON "Payment"("orderId", "sourceKey");

-- CreateIndex
CREATE INDEX "Refund_status_initiatedAt_idx" ON "Refund"("status", "initiatedAt");

-- CreateIndex
CREATE INDEX "Refund_orderItemId_idx" ON "Refund"("orderItemId");

-- CreateIndex
CREATE UNIQUE INDEX "Refund_orderId_externalRefundId_key" ON "Refund"("orderId", "externalRefundId");

-- CreateIndex
CREATE UNIQUE INDEX "Refund_orderId_sourceKey_key" ON "Refund"("orderId", "sourceKey");

-- CreateIndex
CREATE INDEX "RewardTransaction_merchantId_transactedAt_idx" ON "RewardTransaction"("merchantId", "transactedAt");

-- CreateIndex
CREATE UNIQUE INDEX "RewardTransaction_orderId_sourceKey_key" ON "RewardTransaction"("orderId", "sourceKey");

-- CreateIndex
CREATE INDEX "ProductClassification_productId_classifiedAt_idx" ON "ProductClassification"("productId", "classifiedAt");

-- CreateIndex
CREATE INDEX "ProductClassification_categoryId_idx" ON "ProductClassification"("categoryId");

-- CreateIndex
CREATE INDEX "ProductClassification_familyId_idx" ON "ProductClassification"("familyId");

-- CreateIndex
CREATE INDEX "ProductClassification_brandId_idx" ON "ProductClassification"("brandId");

-- CreateIndex
CREATE INDEX "SyncRun_merchantId_startedAt_idx" ON "SyncRun"("merchantId", "startedAt");

-- CreateIndex
CREATE UNIQUE INDEX "SyncRun_merchantId_id_key" ON "SyncRun"("merchantId", "id");

-- CreateIndex
CREATE INDEX "SyncIssue_syncRunId_resolution_idx" ON "SyncIssue"("syncRunId", "resolution");

-- CreateIndex
CREATE INDEX "SyncIssue_orderId_idx" ON "SyncIssue"("orderId");

-- History is append-only. The product pointer selects one assignment.
CREATE TRIGGER "ProductClassification_no_update"
BEFORE UPDATE ON "ProductClassification"
BEGIN
    SELECT RAISE(ABORT, 'Classification history is immutable');
END;

CREATE TRIGGER "ProductClassification_no_delete"
BEFORE DELETE ON "ProductClassification"
BEGIN
    SELECT RAISE(ABORT, 'Classification history is immutable');
END;

CREATE TRIGGER "Product_initial_assignment"
BEFORE INSERT ON "Product" WHEN NEW.currentClassificationId IS NOT NULL
BEGIN
    SELECT RAISE(ABORT, 'Create a product before assigning its classification');
END;

CREATE TRIGGER "Product_current_assignment"
BEFORE UPDATE OF currentClassificationId, familyId, brandId ON "Product"
BEGIN
    SELECT RAISE(ABORT, 'Inconsistent product classification')
    WHERE NEW.currentClassificationId IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM "ProductClassification" c
        WHERE c.id = NEW.currentClassificationId AND c.productId = NEW.id
          AND c.familyId IS NEW.familyId AND c.brandId IS NEW.brandId
    );
    SELECT RAISE(ABORT, 'Manual assignment takes precedence')
    WHERE EXISTS (SELECT 1 FROM "ProductClassification" WHERE id = OLD.currentClassificationId AND manualOverride = 1)
      AND NOT EXISTS (SELECT 1 FROM "ProductClassification" WHERE id = NEW.currentClassificationId AND manualOverride = 1);
END;

COMMIT;
