import type { SupplyCatalog } from '../model/cookbook/supply';
import { cookingIngredients } from '../model/cruise/mealPlan';
import { formatAmount } from '../model/cookbook';
import { variantSummary } from './variantSummary';
import { CruiseDayRecipe, Cruise } from '../model/cruise';
import { MealType } from '../model/cookbook/recipe';

const MEAL_SLOT_ORDER = [MealType.BREAKFAST, MealType.DINNER, MealType.SUPPER, MealType.SNACK];

const POLISH_WEEKDAYS = ['Niedziela', 'Poniedziałek', 'Wtorek', 'Środa', 'Czwartek', 'Piątek', 'Sobota'];
const POLISH_MONTHS = [
  'stycznia', 'lutego', 'marca', 'kwietnia', 'maja', 'czerwca',
  'lipca', 'sierpnia', 'września', 'października', 'listopada', 'grudnia',
];

function formatDayHeader(startDate: string | undefined, dayNumber: number): string {
  if (!startDate) return `# Dzień ${dayNumber}`;
  const [y, m, d] = startDate.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  date.setDate(date.getDate() + (dayNumber - 1));
  return `# ${POLISH_WEEKDAYS[date.getDay()]}, ${date.getDate()} ${POLISH_MONTHS[date.getMonth()]} ${date.getFullYear()}`;
}

function generateRecipeLines(recipe: CruiseDayRecipe, supplyCatalog: SupplyCatalog): string[] {
  const lines: string[] = [];
  lines.push(`### ${recipe.recipe.name}.`);
  lines.push("");
  lines.push("Składniki:");
  for (const { supply, amount } of cookingIngredients(recipe, supplyCatalog)) {
    lines.push(`- ${formatAmount(amount, supply.unit)} ${supply.name}`);
  }
  if (recipe.recipe.variants.length) {
    lines.push('', 'Podstawowy × ' + recipe.crewCount);
    for (const { name } of recipe.recipe.variants) {
      const count = recipe.variantPortions && Object.hasOwn(recipe.variantPortions, name) ? recipe.variantPortions[name] : 0;
      if (count) lines.push(`${name} × ${count} — ${variantSummary(recipe.recipe, supplyCatalog, name)}`);
    }
  }
  lines.push("");
  lines.push("Sposób przygotowania:");
  recipe.recipe.instructions.forEach((step, i) => {
    lines.push(`${i + 1}. ${step}`);
  });
  return lines;
}

export function generateMarkdown(cruise: Cruise): string {
  const dayBlocks: string[] = [];

  for (const day of cruise.mealPlan.days) {
    const blocks: string[] = [];
    blocks.push(formatDayHeader(cruise.startDate, day.dayNumber));

    for (const mealType of MEAL_SLOT_ORDER) {
      const slotRecipes = day.recipes.filter(r => r.mealSlot === mealType);
      let slotContent = `## ${mealType.charAt(0).toUpperCase() + mealType.slice(1)}`;

      if (slotRecipes.length === 0) {
        slotContent += '\nBrak przepisów';
        blocks.push(slotContent);
        continue;
      }

      for (const recipe of slotRecipes) {
        const lines = generateRecipeLines(recipe, cruise.catalog);
        slotContent += '\n\n' + lines.join('\n');
      }

      blocks.push(slotContent);
    }

    dayBlocks.push(blocks.join('\n\n'));
    dayBlocks.push("---")
  }

  return dayBlocks.join('\n\n');
}
