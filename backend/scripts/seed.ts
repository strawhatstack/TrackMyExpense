import { database } from '../src/database.js';

const categories = [
  ['dairy', 'Dairy', 'milk', '#2563EB'],
  ['eggs', 'Eggs', 'egg', '#D97706'],
  ['vegetables', 'Vegetables', 'carrot', '#15803D'],
  ['fruits', 'Fruits', 'apple', '#E11D48'],
  ['staples', 'Staples', 'wheat', '#A16207'],
  ['cooking-essentials', 'Cooking Essentials', 'cooking-pot', '#EA580C'],
  ['beverages', 'Beverages', 'cup-soda', '#0891B2'],
  ['snacks', 'Snacks', 'popcorn', '#F97316'],
  ['sweets-desserts', 'Sweets & Desserts', 'cake-slice', '#DB2777'],
  ['protein-nutrition', 'Protein & Nutrition', 'dumbbell', '#7C3AED'],
  ['instant-food', 'Instant Food', 'soup', '#DC2626'],
  ['bakery', 'Bakery', 'croissant', '#B45309'],
  ['household', 'Household', 'house', '#0D9488'],
  ['personal-care', 'Personal Care', 'bath', '#9333EA'],
  ['stationery', 'Stationery', 'pencil', '#4F46E5'],
  ['electronics', 'Electronics', 'plug', '#475569'],
  ['healthcare', 'Healthcare', 'heart-pulse', '#BE123C'],
  ['others', 'Others', 'shapes', '#64748B'],
] as const;

try {
  await database.$transaction(async (tx) => {
    await tx.merchant.upsert({
      where: { code: 'zepto' },
      create: { code: 'zepto', displayName: 'Zepto', websiteUrl: 'https://www.zepto.com' },
      update: {},
    });
    for (const [index, [code, displayName, icon, colour]] of categories.entries()) {
      await tx.category.upsert({
        where: { code },
        create: { code, displayName, icon, colour, sortOrder: (index + 1) * 10 },
        update: {},
      });
    }
  });
  console.info('Checked Zepto and 18 reference categories. Existing settings were preserved.');
} finally {
  await database.$disconnect();
}
