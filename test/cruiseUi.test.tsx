/** @jest-environment jsdom */
import { TextEncoder } from 'node:util';
import { Cookbook } from '../src/model/cookbook';
import { CookbookProvider } from '../src/app/cookbook/CookbookProvider';
import { cookbookRepository, libraryEntry } from '../src/data/cookbookRepository';
import RecipeList from '../src/app/recipes/RecipeList';
import CruiseDetail from '../src/app/cruises/CruiseDetail';
import React, { useRef, useState } from 'react';
import { act, cleanup, fireEvent, render as renderUI, screen, within } from '@testing-library/react';
import { CruiseProvider, useCruise } from '../src/app/cruises/CruiseProvider';
import CruiseMenuTab from '../src/app/cruises/mealPlan/CruiseMenuTab';
import CruiseSuppliesTab from '../src/app/cruises/supplies/CruiseSuppliesTab';
import { Cruise } from '../src/model/cruise';
import { MealType } from '../src/model/cookbook/recipe';
import { cruiseRepository } from '../src/data/cruiseRepository';
import EditCruisePage from '../src/app/cruises/edit/page';
import { cruiseDuration, cruiseEnd } from '../src/app/cruises/cruiseDates';
import AddCruiseForm from '../src/app/cruises/add/AddCruiseForm';
import CruisesPage from '../src/app/cruises/page';

Object.assign(globalThis, { TextEncoder });
const book = new Cookbook({
  version: 2, cookbookId: 'aa076256-1993-4953-8eee-4327b37ce279', name: 'Kambuz', author: '',
  supplies: [
    { id: 'cebula', name: 'Cebula', unit: 'szt.', dimension: 'count', category: 'Warzywa', isIngredient: true, isVegan: true, isVegetarian: true },
    { id: 'sól', name: 'Sól', unit: 'g', dimension: 'mass', category: 'Przyprawy', isIngredient: true, isVegan: true, isVegetarian: true },
    { id: 'papier', name: 'Papier', unit: 'rolka', dimension: 'count', category: 'Higiena', isIngredient: false },
  ],
  recipies: [{
    id: 'zupa', name: 'Zupa', mealType: [MealType.DINNER], instructions: ['Gotuj'], difficulty: 1, description: '',
    ingredients: [{ id: 'cebula', amount: 0.5, unit: 'szt.' }, { id: 'sól', amount: 1, unit: 'g' }],
    variants: [{ name: 'Bez soli', changes: [{ originalId: 'sól' }] }],
  }],
});
function setLibrary(...books: Cookbook[]) {
  cookbookRepository.save(books.map(value => libraryEntry(value, 'migrated')));
}

function render(ui: React.ReactElement) {
  return renderUI(ui, { wrapper: CookbookProvider });
}

beforeEach(() => setLibrary(book));

let routeId = '';
jest.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams({ id: routeId }),
  useRouter: () => ({ push: jest.fn() }),
}));

let dragEnd: ((event: unknown) => void) | undefined;
jest.mock('@dnd-kit/core', () => {
  const actual = jest.requireActual('@dnd-kit/core');
  return { ...actual, DndContext: (props: { onDragEnd: (event: unknown) => void; children: React.ReactNode }) => {
    dragEnd = props.onDragEnd;
    return React.createElement(actual.DndContext, props);
  } };
});

const recipe = book.recipies[0];
const crew = [{ id: 'crew', name: 'Anna', diet: 'omnivore' as const }];

afterEach(() => { cleanup(); localStorage.clear(); jest.restoreAllMocks(); });

function makeCruise(name: string) {
  return Cruise.createNew(name, 2, crew)
    .updateMealPlan(plan => plan.addRecipe({ day: 1, slot: MealType.DINNER, recipe, portions: 1 }), book)
    .updateMealPlan(plan => plan.addRecipe({ day: 1, slot: MealType.DINNER, recipe, portions: 2 }), book);
}

function Probe() {
  const { cruise, setCruise } = useCruise();
  const [draft, setDraft] = useState('');
  return <div>
    <span>{cruise.name}</span>
    <input aria-label="draft" value={draft} onChange={e => setDraft(e.target.value)} />
    <button onClick={() => setCruise(current => current.rename(current.name))}>Unchanged</button>
    <button onClick={() => setCruise(current => current.rename('Updated'))}>Update</button>
  </div>;
}

function RetryProbe() {
  const { cruise, setCruise } = useCruise();
  const proposed = useRef(cruise.rename('Retry succeeded'));
  return <><span>{cruise.name}</span><button onClick={() => {
    void setCruise(() => proposed.current);
  }}>Retry</button></>;
}

function QueueProbe() {
  const { cruise, setCruise } = useCruise();
  return <button onClick={() => {
    void setCruise(current => current.rename('Renamed'));
    void setCruise(current => current.changeStartDate('2027-05-01'));
  }}>{cruise.name}</button>;
}

function PortionQueueProbe() {
  const { cruise, setCruise } = useCruise();
  const assignments = cruise.mealPlan.getRecipeAssignments({ day: 1, slot: MealType.DINNER });
  return <button onClick={() => {
    for (const assignment of assignments) {
      void setCruise(current => current.updateMealPlan(plan =>
        plan.changePortions({ assignment, portions: assignment.portions + 1 })
      ));
    }
  }}>{assignments.map(assignment => assignment.portions).join(', ')}</button>;
}

describe('cruise UI', () => {
  it('should skip unchanged storage writes and preserve drafts on updates, resetting them on cruise switch', async () => {
    const first = makeCruise('First');
    const second = makeCruise('Second');
    await cruiseRepository.save(first);
    await cruiseRepository.save(second);
    const write = jest.spyOn(Storage.prototype, 'setItem');
    const { rerender } = render(<CruiseProvider key={first.id} cruiseId={first.id}><Probe /></CruiseProvider>);
    fireEvent.change(await screen.findByLabelText('draft'), { target: { value: 'draft' } });
    await act(async () => { fireEvent.click(screen.getByText('Unchanged')); });
    expect(write).not.toHaveBeenCalled();
    await act(async () => { fireEvent.click(screen.getByText('Update')); });
    expect(write).toHaveBeenCalledTimes(1);
    expect((screen.getByLabelText('draft') as HTMLInputElement).value).toBe('draft');
    rerender(<CruiseProvider key={second.id} cruiseId={second.id}><Probe /></CruiseProvider>);
    expect(await screen.findByText('Second')).toBeTruthy();
    expect((screen.getByLabelText('draft') as HTMLInputElement).value).toBe('');
  });

  it('should change variant portions only on the chosen assignment and never edits ingredients', async () => {
    const cruise = makeCruise('Cruise');
    await cruiseRepository.save(cruise);
    render(<CruiseProvider cruiseId={cruise.id}><CruiseMenuTab /></CruiseProvider>);
    const controls = await screen.findAllByLabelText('Zwiększ liczbę porcji: Bez soli');
    expect(screen.queryByText('Edytuj składniki')).toBeNull();
    await act(async () => { fireEvent.click(controls[1]); });
    const read = async () => (await cruiseRepository.getById(cruise.id))!.mealPlan.getRecipeAssignments({ day: 1, slot: MealType.DINNER });
    expect((await read()).map(a => a.variantPortions['Bez soli'] ?? 0)).toEqual([0, 1]);
    const card = controls[1].closest('li')!;
    await act(async () => { fireEvent.click(within(card).getByText('Usuń')); });
    expect((await read()).map(a => a.portions)).toEqual([1]);
  });
  it('should label a matching variant without marking the base as vegan', async () => {
    const data = book.toJSON();
    const activeBook = new Cookbook({ ...data, supplies: data.supplies.map(item =>
      item.id === 'sól' ? { ...item, isVegan: false } : item) });
    setLibrary(activeBook);
    render(<RecipeList selectedRecipieId={null} onSelectRecipie={() => undefined} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Wegańskie', hidden: true }));
    const item = screen.getByText('Zupa').closest('li')!;
    expect(within(item).getByText('Pasujące warianty: Bez soli')).toBeTruthy();
    expect(within(item).queryByText('Wegańskie')).toBeNull();
  });

  it('should bind a new cruise by tapping a recipe in the phone meal picker', async () => {
    const cruise = Cruise.createNew('Rejs', 1, crew);
    await cruiseRepository.save(cruise);
    render(<CruiseProvider cruiseId={cruise.id}><CruiseMenuTab /></CruiseProvider>);
    fireEvent.click(await screen.findByText('Dodaj przepis'));
    fireEvent.change(screen.getByLabelText('Dodaj do posiłku'), { target: { value: MealType.SUPPER } });
    await act(async () => { fireEvent.click(screen.getByText(recipe.name)); });
    const saved = (await cruiseRepository.getById(cruise.id))!;
    expect(saved.cookbookId).toBe(book.cookbookId);
    expect(saved.mealPlan.days[0].recipes[0].mealSlot).toBe(MealType.SUPPER);
  });

  it('should bind the selected book on the first supply and resolve it again on reopening', async () => {
    const cruise = Cruise.createNew('Rejs', 1, crew);
    await cruiseRepository.save(cruise);
    setLibrary(Cookbook.empty('Inna'), book);
    const page = <CruiseProvider cruiseId={cruise.id}><CruiseDetail /></CruiseProvider>;
    const first = render(page);
    const selector = await screen.findByLabelText(/Książka kucharska rejsu/);
    fireEvent.click(screen.getByText('Dodatkowe zakupy'));
    expect(screen.queryByText('Papier')).toBeNull();
    fireEvent.change(selector, { target: { value: book.cookbookId } });
    expect((await cruiseRepository.getById(cruise.id))!.cookbookId).toBeUndefined();
    const add = await screen.findByTitle('Dodaj do listy zakupów');
    await act(async () => { fireEvent.click(add); });
    expect((await cruiseRepository.getById(cruise.id))!.cookbookId).toBe(book.cookbookId);
    expect(screen.queryByLabelText(/Książka kucharska rejsu/)).toBeNull();
    first.unmount();
    render(page);
    fireEvent.click(await screen.findByText('Plan posiłków'));
    fireEvent.click(screen.getByText('Dodaj przepis'));
    expect(await screen.findByText('Zupa')).toBeTruthy();
  });

  it('should keep snapshots readable without substituting a different book', async () => {
    const cruise = makeCruise('Rejs');
    await cruiseRepository.save(cruise);
    setLibrary(Cookbook.empty('Inna'));
    render(<CruiseProvider cruiseId={cruise.id}><CruiseDetail /></CruiseProvider>);
    expect(await screen.findByText(/Wczytaj książkę „Kambuz”/)).toBeTruthy();
    expect(screen.queryByText('Aktualizuj rejs z książki kucharskiej')).toBeNull();
    fireEvent.click(screen.getByText('Plan posiłków'));
    expect(await screen.findAllByLabelText('Zwiększ liczbę porcji: Bez soli')).toHaveLength(2);
  });

  it('should reorder in both directions and move across days and slots with one write per move', async () => {
    const cruise = makeCruise('Cruise').updateMealPlan(plan => plan.addRecipe({ day: 2, slot: MealType.SUPPER, recipe, portions: 3 }), book);
    await cruiseRepository.save(cruise);
    render(<CruiseProvider cruiseId={cruise.id}><CruiseMenuTab /></CruiseProvider>);
    await screen.findAllByLabelText('Zwiększ liczbę porcji');
    const write = jest.spyOn(Storage.prototype, 'setItem');
    const assignments = async (day: number, slot: MealType) => (await cruiseRepository.getById(cruise.id))!.mealPlan.getRecipeAssignments({ day, slot });
    const drop = async (source: Awaited<ReturnType<typeof assignments>>[number], day: number, slot: MealType, targetDay: number, targetSlot: MealType, before?: Awaited<ReturnType<typeof assignments>>[number]) => {
      await act(async () => dragEnd!({
        active: { id: source.key, data: { current: { type: 'recipe', assignment: source, dayNumber: day, mealSlot: slot } } },
        over: before
          ? { id: before.key, data: { current: { type: 'recipe', assignment: before, dayNumber: targetDay, mealSlot: targetSlot } } }
          : { id: `day-slot-${targetDay}-${targetSlot}`, data: { current: {} } },
      }));
    };
    const [first, second] = await assignments(1, MealType.DINNER);
    await drop(first, 1, MealType.DINNER, 1, MealType.DINNER, second);
    expect((await assignments(1, MealType.DINNER)).map(a => a.portions)).toEqual([2, 1]);
    await drop(first, 1, MealType.DINNER, 1, MealType.DINNER, second);
    expect((await assignments(1, MealType.DINNER)).map(a => a.portions)).toEqual([1, 2]);
    await drop(first, 1, MealType.DINNER, 2, MealType.SUPPER, (await assignments(2, MealType.SUPPER))[0]);
    expect((await assignments(1, MealType.DINNER)).map(a => a.portions)).toEqual([2]);
    expect((await assignments(2, MealType.SUPPER)).map(a => a.portions)).toEqual([1, 3]);
    expect(write).toHaveBeenCalledTimes(3);
  });

  it('should keep the previous hash on cancellation and updates only after confirmation', async () => {
    const cruise = makeCruise('Cruise');
    await cruiseRepository.save(cruise);
    const other = makeCruise('Other');
    await cruiseRepository.save(other);
    const activeBook = new Cookbook({ ...book.toJSON(), author: 'Kasia' });
    setLibrary(Cookbook.empty('Inna'), activeBook);
    const confirm = jest.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
    render(<CruiseProvider cruiseId={cruise.id}><CruiseDetail /></CruiseProvider>);
    const update = await screen.findByText('Aktualizuj rejs z książki kucharskiej');
    await act(async () => { fireEvent.click(update); });
    expect((await cruiseRepository.getById(cruise.id))!.cookbookHash).toBe(book.cookbookHash);
    await act(async () => { fireEvent.click(update); });
    expect(confirm).toHaveBeenCalledTimes(2);
    expect((await cruiseRepository.getById(cruise.id))!.cookbookHash).toBe(activeBook.cookbookHash);
    expect((await cruiseRepository.getById(other.id))!.cookbookHash).toBe(book.cookbookHash);
  });

  it('should reset edit form when the actual route changes cruise', async () => {
    const first = makeCruise('First');
    const second = makeCruise('Second');
    await cruiseRepository.save(first);
    await cruiseRepository.save(second);
    routeId = first.id;
    const { rerender } = render(<EditCruisePage />);
    fireEvent.change(await screen.findByLabelText('Nazwa rejsu'), { target: { value: 'Unsaved' } });
    routeId = second.id;
    rerender(<EditCruisePage />);
    expect((await screen.findByLabelText<HTMLInputElement>('Nazwa rejsu')).value).toBe('Second');
  });

  it('should show the new cruise when the details route changes ID', async () => {
    const first = makeCruise('First');
    const second = makeCruise('Second');
    await cruiseRepository.save(first);
    await cruiseRepository.save(second);
    routeId = first.id;
    const { rerender } = render(<CruisesPage />);
    expect(await screen.findByText('First')).toBeTruthy();
    routeId = second.id;
    rerender(<CruisesPage />);
    expect(await screen.findByText('Second')).toBeTruthy();
  });

  it('should retry the same cruise after a storage failure', async () => {
    const cruise = makeCruise('First');
    await cruiseRepository.save(cruise);
    render(<CruiseProvider cruiseId={cruise.id}><RetryProbe /></CruiseProvider>);
    const retry = await screen.findByText('Retry');
    const originalSetItem = Storage.prototype.setItem;
    const write = jest.spyOn(Storage.prototype, 'setItem').mockImplementationOnce(() => { throw new Error('quota'); });
    await act(async () => { fireEvent.click(retry); });
    expect(screen.getByText('First')).toBeTruthy();
    write.mockImplementation(originalSetItem);
    await act(async () => { fireEvent.click(retry); });
    expect(screen.getByText('Retry succeeded')).toBeTruthy();
    expect((await cruiseRepository.getById(cruise.id))!.name).toBe('Retry succeeded');
  });

  it('should queue portion edits from one render and retain later edits after a failed save', async () => {
    const cruise = makeCruise('Cruise');
    await cruiseRepository.save(cruise);
    const save = jest.spyOn(cruiseRepository, 'save').mockRejectedValueOnce(new Error('quota'));
    render(<CruiseProvider cruiseId={cruise.id}><PortionQueueProbe /></CruiseProvider>);
    const button = await screen.findByRole('button', { name: '1, 2' });
    await act(async () => { fireEvent.click(button); });
    expect(button.textContent).toBe('1, 3');
    expect(save).toHaveBeenCalledTimes(2);
    await act(async () => { fireEvent.click(button); });
    expect(button.textContent).toBe('2, 4');
    const stored = (await cruiseRepository.getById(cruise.id))!;
    expect(stored.mealPlan.getRecipeAssignments({ day: 1, slot: MealType.DINNER }).map(item => item.portions)).toEqual([2, 4]);
  });

  it('should apply later changes to the last saved cruise', async () => {
    const cruise = makeCruise('First');
    await cruiseRepository.save(cruise);
    const save = cruiseRepository.save;
    let releaseSave!: () => void;
    const pending = new Promise<void>(resolve => { releaseSave = resolve; });
    const writes = jest.spyOn(cruiseRepository, 'save').mockImplementationOnce(async next => {
      await pending;
      await save(next);
    });

    render(<CruiseProvider cruiseId={cruise.id}><QueueProbe /></CruiseProvider>);
    const button = await screen.findByRole('button', { name: 'First' });
    await act(async () => { fireEvent.click(button); });
    expect(writes).toHaveBeenCalledTimes(1);
    expect(button.textContent).toBe('First');

    await act(async () => { releaseSave(); });
    expect(button.textContent).toBe('Renamed');
    expect(await cruiseRepository.getById(cruise.id)).toEqual(expect.objectContaining({
      name: 'Renamed', startDate: '2027-05-01',
    }));
  });

  it.each([
    // Count both endpoints across New Year, leap day and the Polish DST changes.
    ['2026-12-31', '2027-01-01', 2],
    ['2028-02-28', '2028-03-01', 3],
    ['2027-03-27', '2027-03-29', 3],
    ['2027-10-30', '2027-11-01', 3],
  ] as const)('counts calendar days from %s to %s', (start, end, days) => {
    expect(cruiseDuration(start, end)).toBe(days);
    expect(cruiseEnd(start, days)).toBe(end);
  });

  it('requires dates and confirms removal of recipes when shortening a cruise', async () => {
    const cruise = makeCruise('First').changeStartDate('2027-05-01')
      .updateMealPlan(plan => plan.addRecipe({ day: 2, slot: MealType.SUPPER, recipe, portions: 1 }), book);
    await cruiseRepository.save(cruise);
    routeId = cruise.id;
    render(<EditCruisePage />);
    const end = await screen.findByLabelText('Data zakończenia') as HTMLInputElement;
    expect(end.value).toBe('2027-05-02');
    const save = screen.getByText('Zapisz zmiany');
    const confirm = jest.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
    for (const value of ['', '2027-04-30']) {
      fireEvent.change(end, { target: { value } });
      expect(end.checkValidity()).toBe(false);
      fireEvent.click(save);
    }
    expect(confirm).not.toHaveBeenCalled();
    fireEvent.change(end, { target: { value: cruise.startDate } });
    screen.getByText('Długość rejsu: 1 dzień');
    fireEvent.click(save);
    expect((await cruiseRepository.getById(cruise.id))!.mealPlan.days[1].recipes).toHaveLength(1);
    await act(async () => { fireEvent.click(save); });
    expect(confirm).toHaveBeenCalledTimes(2);
    expect((await cruiseRepository.getById(cruise.id))!.duration).toBe(1);
  });

  it('should keep crew edits local until the cruise form is submitted', async () => {
    const original = Cruise.createNew('Cruise', 1, [...crew, { id: 'second', name: 'Beata', diet: 'omnivore' }]);
    await cruiseRepository.save(original);
    routeId = original.id;
    const cancelled = render(<EditCruisePage />);
    fireEvent.change(await screen.findByDisplayValue('Anna'), { target: { value: 'Draft' } });
    fireEvent.click(screen.getByRole('button', { name: 'Anuluj' }));
    cancelled.unmount();
    expect((await cruiseRepository.getById(original.id))!.crew.members[0].name).toBe('Anna');

    jest.spyOn(window, 'confirm').mockReturnValue(true);
    render(<EditCruisePage />);
    await screen.findByDisplayValue('Anna');
    fireEvent.click(screen.getAllByRole('button', { name: 'Rozwiń' })[0]);
    fireEvent.click(screen.getByRole('button', { name: 'Usuń członka załogi' }));
    fireEvent.click(screen.getByText('Zapisz zmiany'));
    expect((await cruiseRepository.getById(original.id))!.crew.members).toHaveLength(2);
    fireEvent.change(screen.getByLabelText('Data rozpoczęcia'), { target: { value: '2027-05-01' } });
    fireEvent.change(screen.getByLabelText('Data zakończenia'), { target: { value: '2027-05-01' } });
    fireEvent.change(screen.getByDisplayValue('Beata'), { target: { value: 'Barbara' } });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Zapisz zmiany' })); });
    expect((await cruiseRepository.getById(original.id))!.crew.members).toEqual([
      { id: 'second', name: 'Barbara', diet: 'omnivore' },
    ]);
  });

  it('should create a cruise with a member from the add form draft', async () => {
    renderUI(<AddCruiseForm />);
    fireEvent.change(screen.getByLabelText('Data rozpoczęcia'), { target: { value: '2027-02-13' } });
    fireEvent.change(screen.getByLabelText('Data zakończenia'), { target: { value: '2027-02-20' } });
    screen.getByText('Długość rejsu: 8 dni');
    fireEvent.change(screen.getByLabelText('Nazwa rejsu'), { target: { value: 'New cruise' } });
    fireEvent.click(screen.getByRole('button', { name: '+ Zaokrętuj' }));
    fireEvent.change(screen.getByDisplayValue('Załogant #1'), { target: { value: 'Anna' } });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Zapisz rejs' })); });
    const [created] = await cruiseRepository.getAll();
    // February 13 through 20 includes both dates.
    expect(created).toMatchObject({ startDate: '2027-02-13', duration: 8 });
    expect(created.crew.members).toEqual([expect.objectContaining({ name: 'Anna', diet: 'omnivore' })]);
  });

  it('should cancel or confirm a supply scaling collision and merge base amounts', async () => {
    const supply = book.catalog.nonIngredients[0];
    const cruise = makeCruise('Cruise')
      .updateSupplies(supplies => supplies.add({ id: supply.id, amount: 3, isPerPerson: false, isPerDay: false }), book)
      .updateSupplies(supplies => supplies.add({ id: supply.id, amount: 5, isPerPerson: true, isPerDay: false }), book);
    await cruiseRepository.save(cruise);
    const confirm = jest.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
    render(<CruiseProvider cruiseId={cruise.id}><CruiseSuppliesTab /></CruiseProvider>);
    const shopping = (await screen.findByText('Lista zakupów')).parentElement!;
    const fixedRow = (await within(shopping).findAllByText(supply.name))[0].closest('li')!;
    await act(async () => { fireEvent.change(within(fixedRow).getByRole('combobox'), { target: { value: 'perPerson' } }); });
    expect((await cruiseRepository.getById(cruise.id))!.supplies.entries).toHaveLength(2);
    await act(async () => { fireEvent.change(within(fixedRow).getByRole('combobox'), { target: { value: 'perPerson' } }); });
    expect(confirm).toHaveBeenCalledTimes(2);
    expect((await cruiseRepository.getById(cruise.id))!.supplies.entries).toEqual([
      expect.objectContaining({ id: supply.id, amount: 8, isPerPerson: true, isPerDay: false }),
    ]);
  });

});
