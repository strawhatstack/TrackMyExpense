# Database design

TrackMyExpense uses the existing Prisma 7 client and better-sqlite3 adapter in `backend/src/database.ts`. All application data lives in the configured local SQLite file. Phase 2 adds 15 models in `20261228204100_expense_ledger`. The original migration, `AppMetadata` and Prisma migration history remain intact.

## Workspace migration

The additive migration `20261228211600_local_workspace` preserves the previous two migrations. `AppMetadata` stores a validated JSON preferences record. `ImportReceipt` records a unique digest of a normalised order version and its order ID within the same transaction. `ClassificationJob` holds one resumable state per product. `ClassificationCache` separates model output keys from remembered correction keys. The current classification can include a variant, product type and promotional assessment. Cancelled runs use a dedicated flag so partial writes remain visible.

Custom icons use optional `AppMetadata` entries. Products use `product-icon:<productId>` and families use `product-icon:family-<familyId>`, matching the IDs in the Products view. Each can store one emoji or a 128 × 128 PNG data URL. Categories use `category-icon:<categoryId>` for a PNG thumbnail and keep the built-in icon in `Category.icon`. Category edits and image changes save together in a transaction. Local database backups include the overrides. Resetting an icon removes only its entry.

## Relationships

```mermaid
erDiagram
  Order ||--o{ ImportReceipt : versions
  Product ||--o| ClassificationJob : queues
  Merchant ||--o{ Order : owns
  Merchant ||--o{ Product : lists
  Merchant ||--o{ SyncRun : scopes
  Merchant ||--o{ RewardTransaction : issues
  Order ||--o{ Shipment : splits
  Order ||--o{ OrderItem : contains
  Shipment o|--o{ OrderItem : carries
  Product ||--o{ OrderItem : identifies
  Order ||--o{ OrderAdjustment : explains
  OrderItem o|--o{ OrderAdjustment : scopes
  Order ||--o{ Payment : receives
  Order ||--o{ Refund : credits
  OrderItem o|--o{ Refund : concerns
  Order ||--o{ RewardTransaction : records
  Category o|--o{ Category : parents
  Category ||--o{ ProductFamily : groups
  Brand o|--o{ Product : brands
  ProductFamily o|--o{ Product : groups
  Product ||--o{ ProductClassification : history
  Product o|--o| ProductClassification : selects
  Category ||--o{ ProductClassification : assigns
  ProductFamily o|--o{ ProductClassification : assigns
  Brand o|--o{ ProductClassification : assigns
  SyncRun ||--o{ SyncIssue : reports
  Order o|--o{ SyncIssue : concerns
```

## Responsibilities

| Model                 | What it owns                                                                                                                                                                                    |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Merchant              | Stable code, display name, trusted website origin and enabled flag.                                                                                                                             |
| Order                 | Merchant-scoped external ID, reference, safe source URL, placement instant and original time zone. Holds source evidence, calculated totals, reconciliation state and sync timestamps.          |
| Shipment              | Order-scoped sequence, optional external ID, delivery type, status and delivery instant.                                                                                                        |
| OrderItem             | One occurrence of a product. Keeps original name, pack label, quantity text, prices, delivery and refund counts. Repeated products can have different prices or shipments.                      |
| Product               | Merchant listing identity, optional public links, pack measurements, brand, family and current classification pointer. First and last seen use the earliest and latest observed order instants. |
| ProductFamily         | Stable cross-merchant group such as Milk or Paneer, with category and preferred unit.                                                                                                           |
| Brand                 | Shared brand identity using Unicode normalisation, collapsed whitespace and case folding.                                                                                                       |
| Category              | Stable code, editable display attributes, optional parent, sort order and active flag.                                                                                                          |
| OrderAdjustment       | One signed discount, fee, tax, waiver, redemption or other adjustment, optionally tied to a line.                                                                                               |
| Payment               | An individual payment attempt and its evidence. Split payments are separate rows.                                                                                                               |
| Refund                | One refund lifecycle, with independent expected and confirmed values and optional item link.                                                                                                    |
| RewardTransaction     | Earned or redeemed reward units, with a distinct optional monetary equivalent.                                                                                                                  |
| ProductClassification | An immutable assignment of category, optional family and brand, with provenance and time.                                                                                                       |
| SyncRun               | Merchant, requested local cutoff date, run status, start and finish, order and product counts and a safe summary.                                                                               |
| SyncIssue             | A typed issue with severity, a fixed description, optional order, resolution state and timestamps.                                                                                              |

Internal IDs are opaque Prisma-generated strings. Placement, observation, payment and refund instants use DateTime. Keep the original source zone for civil dates and reporting. The requested sync cutoff is a calendar date in YYYY-MM-DD format. It cannot precede 1 July 2026.

## Integrity and query paths

- Foreign keys restrict deletions. Composite foreign keys keep the product and order in one merchant, the shipment and line in one order, adjustments and refunds on their own order, and sync issues inside the run's merchant.
- Compound unique indexes containing an internal ID provide the exact parent keys SQLite requires for these relationships. Other unique indexes protect merchant codes, external IDs, source keys, fallback identities and shipment sequences. SQLite permits multiple missing external IDs.
- Order indexes cover placement time, merchant history, status and reconciliation. Product history follows `OrderItem(productId, orderId)` to order placement time. Use line snapshots for historical price charts.
- Family, brand, category and current assignment indexes support catalogue filters. Find pending products by merchant and a null current classification. Refund status and initiation time support follow-up. Sync history uses merchant and start time.
- The migration adds SQLite checks for integer storage, supported enums, signs, counts, currency, payment evidence and compatible quantities. The classification triggers and checks live in migration SQL. Review them whenever a future migration rebuilds a table, since the Prisma schema alone does not express them.

## Classification policy

`recordClassification` in `backend/src/persistence/catalogue.ts` persists an assignment already supplied by a caller. It never calls an AI model. New products start unclassified. The optional original brand may be known before classification.

Each decision appends a row. The product points to exactly one active decision once classified. Manual decisions take precedence over AI regardless of time. Among decisions of equal precedence, the most recent classification timestamp wins, with the latest write breaking ties. A later AI result may be retained as history while a manual decision stays active.

The current classification owns the category. The product has no second category field. A composite foreign key requires the selected family to belong to that category. The same transaction updates the product's pointer, family and brand. SQLite triggers reject mismatched assignments, edits or deletions of history and replacement of a manual choice with AI. A new manual decision can correct an older one. Re-importing a product leaves these choices alone.

## Operations

Use `npm run db:generate`, `npm run db:migrate` and `npm run db:seed` from the repository root. The seed uses empty updates by stable code for Zepto and the 18 categories. Reseeding preserves edits, deactivated rows and sort order. Keep the stable codes when customising display names. Only reference data is seeded.

See [expense accounting](expense-accounting.md), [quantity normalisation](quantity-normalisation.md) and [import strategy](import-strategy.md) for the calculation and write rules.
