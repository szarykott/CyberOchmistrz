'use client';

import { useSortable } from '@dnd-kit/sortable';
import { useCruise } from '../CruiseProvider';
import { cookingIngredients, totalPortions } from '@/model/cruise/mealPlan';
import { formatAmount } from '@/model/cookbook';
import { variantSummary } from '@/utils/variantSummary';
import { CSS } from '@dnd-kit/utilities';
import { RecipeAssignment } from '@/model/cruise';
import { MealType } from '@/model/cookbook/recipe';

interface DraggableRecipeItemProps {
  assignment: RecipeAssignment;
  dayNumber: number;
  mealSlot: MealType;
  onRemoveRecipe: (assignment: RecipeAssignment) => void;
  onCrewCountChange: (assignment: RecipeAssignment, portions: number, variant?: string) => void;
  isDragging?: boolean;
}

export default function DraggableRecipeItem({
  assignment,
  dayNumber,
  mealSlot,
  onRemoveRecipe,
  onCrewCountChange,
  isDragging = false,
}: DraggableRecipeItemProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging: isSortableDragging,
  } = useSortable({
    id: assignment.key,
    data: { type: 'recipe', assignment, dayNumber, mealSlot },
  });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging || isSortableDragging ? 0.5 : 1,
  };

  const recipeData = assignment.recipe;

  const crewCount = assignment.portions;
  const { cruise } = useCruise();
  const total = totalPortions(assignment);
  const canDecrement = crewCount > 0 && total > 1;

  return (
    <li
      ref={setNodeRef}
      style={style}
      className={`p-2 md:p-3 border rounded-lg dark:border-gray-600 ${
        isDragging || isSortableDragging ? 'border-blue-500' : ''
      }`}
    >
      <div className="flex flex-col gap-2">
        <div className="flex justify-between items-center gap-2">
          <div
            {...attributes}
            {...listeners}
            className="cursor-grab active:cursor-grabbing p-1 text-muted hover:text-gray-600 dark:text-gray-500 dark:hover:text-muted touch-none select-none"
            title="Przeciągnij, aby zmienić kolejność lub posiłek"
            style={{ touchAction: 'none' }}
          >
            <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor">
              <circle cx="3" cy="3" r="1" />
              <circle cx="3" cy="8" r="1" />
              <circle cx="3" cy="13" r="1" />
              <circle cx="8" cy="3" r="1" />
              <circle cx="8" cy="8" r="1" />
              <circle cx="8" cy="13" r="1" />
              <circle cx="13" cy="3" r="1" />
              <circle cx="13" cy="8" r="1" />
              <circle cx="13" cy="13" r="1" />
            </svg>
          </div>
          <div className="flex-1 min-w-0">
            <span className="font-medium text-sm md:text-base">
              {recipeData.name}
              {recipeData.variants.length > 0 && <small className="block">Podstawowy</small>}
            </span>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() =>
                canDecrement && onCrewCountChange(assignment, crewCount - 1)
              }
              disabled={!canDecrement}
              className="btn-secondary btn-small px-2 disabled:opacity-40 disabled:cursor-not-allowed"
              aria-label="Zmniejsz liczbę porcji"
            >
              −
            </button>
            <span className="min-w-[2ch] text-center text-sm md:text-base tabular-nums">
              {crewCount}
            </span>
            <button
              type="button"
              onClick={() => onCrewCountChange(assignment, crewCount + 1)}
              className="btn-secondary btn-small px-2"
              aria-label="Zwiększ liczbę porcji"
            >
              +
            </button>
          </div>
        </div>
        {recipeData.variants.map(({ name }) => {
          const count = Object.hasOwn(assignment.variantPortions, name) ? assignment.variantPortions[name] : 0;
          return <div key={name} className="flex items-center justify-between gap-2">
            <div className="min-w-0 text-sm">
              <strong>{name}</strong>
              <p>{variantSummary(recipeData, cruise.catalog, name)}</p>
            </div>
            <div className="flex items-center gap-2">
              <button type="button" className="btn-secondary btn-small" disabled={!count || total <= 1}
                aria-label={'Zmniejsz liczbę porcji: ' + name}
                onClick={() => onCrewCountChange(assignment, count - 1, name)}>−</button>
              <span>{count}</span>
              <button type="button" className="btn-secondary btn-small"
                aria-label={'Zwiększ liczbę porcji: ' + name}
                onClick={() => onCrewCountChange(assignment, count + 1, name)}>+</button>
            </div>
          </div>;
        })}
        <details className="text-sm">
          <summary className="cursor-pointer">Przygotowanie · razem porcji: {total}</summary>
          <ul className="py-2">
            {cookingIngredients(assignment, cruise.catalog).map(({ supply, amount }) =>
              <li key={supply.id}>{supply.name} — {formatAmount(amount, supply.unit)}</li>)}
          </ul>
          <ol className="list-decimal pl-5">
            {recipeData.instructions.map((step, index) => <li key={index}>{step}</li>)}
          </ol>
        </details>
        <div className="flex justify-end gap-2 mt-1">
          <button
            onClick={() => onRemoveRecipe(assignment)}
            className="btn-remove px-2 py-1 text-xs md:text-sm"
          >
            Usuń
          </button>
        </div>
      </div>
    </li>
  );
}
