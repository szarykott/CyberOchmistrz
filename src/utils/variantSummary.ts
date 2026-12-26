import { formatAmount, type Recipie, type SupplyCatalog } from '../model/cookbook';

export function variantSummary(recipe: Recipie, catalog: SupplyCatalog, name: string) {
  const variant = recipe.variants.find(item => item.name === name);
  if (!variant) throw new Error('Brak wariantu: ' + name);
  return variant.changes.map(({ originalId, ingredient }) => {
    const original = originalId && catalog.getById(originalId)?.name;
    if (!ingredient) return 'Pomiń: ' + original;
    const product = catalog.getById(ingredient.id)!;
    const replacement = product.name + ' (' + formatAmount(ingredient.amount, ingredient.unit ?? product.unit) + '/os.)';
    return original ? original + ' → ' + replacement : 'Dodaj: ' + replacement;
  }).join(' · ');
}
