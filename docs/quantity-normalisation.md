# Quantity normalisation

`shared/src/quantity.ts` parses one merchant pack. The original label is preserved verbatim by `normalisePack`. The product keeps its source label, and each order line keeps its own historical label and original quantity text.

## Storage

Store one million integer micro-units per gram, millilitre or piece in `Product.packQuantityMicros`. The unit and dimension must match. All three fields are null together when the exact quantity is unavailable.

| Dimension | Accepted units, case insensitive                     | Canonical unit | Multiplier |
| --------- | ---------------------------------------------------- | -------------- | ---------- |
| Weight    | g, gm, gms, gram, grams                              | G              | 1          |
| Weight    | kg, kgs, kilogram, kilograms                         | G              | 1,000      |
| Volume    | ml, millilitre, millilitres, milliliter, milliliters | ML             | 1          |
| Volume    | l, L, ltr, litre, litres, liter, liters              | ML             | 1,000      |
| Count     | pc, pcs, piece, pieces                               | PCS            | 1          |
| Count     | dozen                                                | PCS            | 12         |

The parser accepts a decimal quantity with an optional positive integer multiplier separated by x, X or ×. It converts the decimal digits into an integer numerator and divides by the exact decimal scale after applying the multiplier and unit conversion. No floating-point conversion or rounding is involved.

| Label        | One merchant pack |
| ------------ | ----------------- |
| 3 x 200 ml   | 600 ml            |
| 1.25 kg      | 1,250 g           |
| 0.5 dozen    | 6 pieces          |
| 75 g or 80 g | Unknown           |

Ambiguous ranges, alternative weights, unsupported units, zero, malformed input, values beyond signed 64-bit storage and quantities with an unrepresentable fractional remainder stay unknown. A missing weight never becomes zero.

## Products and unit prices

The Products page groups by current family within a category. Unassigned products remain separately identifiable. For each dimension, divide the sum of eligible delivered paise by the sum of those same lines’ standard quantities. Round the final ratio once to the nearest paise per kg, litre or piece. A missing line price excludes the corresponding quantity from this price denominator. A known physical quantity still counts in the displayed total. Compare the lowest and highest individual eligible rates separately. The chart selector switches dimensions for mixed families.

## Analytics and display

Use `deliveredLine` in the backend to determine eligible pack counts. Pass the count and one pack's quantity to `quantityForPacks`. Two packs of 3 × 200 ml yield 1,200 ml. The six inner containers do not become six purchased packs.

`addQuantities` rejects different dimensions. Keep weight, volume and count totals separate even within one family. Do not assume a density or convert a piece to a weight. If pack size is unknown, pack counts can still be reported separately.

`formatQuantity` uses kilograms or litres at 1,000 canonical units and above. Otherwise it uses grams, millilitres or pieces. A compatible preferred unit overrides automatic selection. Formatting retains exact fractional digits and trims trailing zeroes. Quantities in JSON use integer strings for micros, like paise.
