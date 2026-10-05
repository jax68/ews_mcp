// ==========================================
// КОНСТАНТЫ И ТИПЫ
// ==========================================

export const CATEGORY_COLORS = [
  'Red', 'Orange', 'Peach', 'Yellow', 'Green',
  'Teal', 'Olive', 'Blue', 'Purple', 'Maroon', 
  'Steel', 'Dark Steel', 'Gray', 'Dark Gray', 'Black',
  'Dark Red', 'Dark Orange', 'Dark Peach', 'Dark Yellow', 'Dark Green',
  'Dark Teal', 'Dark Olive', 'Dark Blue', 'Dark Purple', 'Dark Maroon'
] as const;

export type CategoryColorName = typeof CATEGORY_COLORS[number] | 'None';

// ==========================================
// ФУНКЦИИ
// ==========================================

// Имя → код. Любая неизвестная строка (включая 'None') → -1
export const getCategoryColorCode = (name: string): number => {
  if (name === 'None') return -1;
  const index = CATEGORY_COLORS.indexOf(name as typeof CATEGORY_COLORS[number]);
  return index === -1 ? -1 : index;
};

// Код → имя. Любой недопустимый код → 'None'
export const getCategoryColorName = (code: number): CategoryColorName =>
  code >= 0 && code < CATEGORY_COLORS.length ? CATEGORY_COLORS[code] : 'None';

// Все имена (с 'None' в начале)
export const getAllCategoryColorNames = (): CategoryColorName[] =>
  ['None', ...CATEGORY_COLORS];
