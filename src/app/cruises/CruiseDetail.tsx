'use client';

import { useCookbook } from '../cookbook/CookbookProvider';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import CruiseSuppliesTab from './supplies/CruiseSuppliesTab';
import ShoppingListTab from './supplies/ShoppingListTab';
import CruiseMenuTab from './mealPlan/CruiseMenuTab';
import CruiseInfoTab from './details/CruiseInfoTab';
import { useCruise } from './CruiseProvider';

export default function CruiseDetail() {
  const router = useRouter();
  const { cruise, setCruise } = useCruise();
  const { book, available } = useCookbook();
  const blocked = cruise.catalogError(available ? book : undefined);
  const canUpdate = available && cruise.cookbookId === book.cookbookId && cruise.cookbookHash !== book.cookbookHash;

  async function updateCookbook() {
    try {
      await setCruise(current => {
        const result = current.prepareUpdate(book);
        if (!result.cruise || result.errors.length) {
          window.alert(['Nie można zaktualizować rejsu.', ...result.errors].join('\n'));
          return current;
        }
        const count = current.mealPlan.days.reduce((n, day) => n + day.recipes.length, 0);
        const summary = [
          'Zaktualizować cały rejs z książki „' + book.name + '”?',
          'Liczba przypisań dań: ' + count + '. Produkty w rejsie: ' + current.catalog.all.length + '.',
          'Zastąpimy przepisy, warianty i dane produktów, w tym przeliczniki i właściwości dietetyczne. Sprawdzimy diety i przeliczymy zakupy.',
        ];
        return window.confirm(summary.join('\n')) ? result.cruise : current;
      });
    } catch {
      // The provider reports storage errors and retains the previous cruise.
    }
  }
  const [activeTab, setActiveTab] = useState<'info' | 'plan' | 'supplies' | 'shopping'>('info');

  if (!cruise) {
    return (
      <div className="empty-state">
        <p className="text-xl text-muted-dark">Nie znaleziono rejsu</p>
        <button
          onClick={() => router.push('/cruises')}
          className="empty-state-link"
        >
          Wróć do listy rejsów
        </button>
      </div>
    );
  }

  return (
    <div className="container-centered container-max-w-lg container-white flex flex-col h-full">
      <div className="flex-between p-3 md:p-6 border-b">
        <h1 className="heading-primary truncate">{cruise.name}</h1>
        <div className="flex gap-3">
          <button
            onClick={() => router.push('/cruises')}
            className="text-muted hover:text-gray-900"
          >
            Wróć
          </button>
        </div>
      </div>

      {blocked && <section role="status" className="p-3 text-sm space-y-2">
        <p>{blocked}</p>
        {canUpdate && <>
          <button type="button" className="btn-primary" onClick={updateCookbook}>Aktualizuj rejs z książki kucharskiej</button>
        </>}
      </section>}
      <div className="tab-container">
        <div className="tab-buttons">
          <button
            onClick={() => setActiveTab('info')}
            className={`btn-tab ${
              activeTab === 'info'
                ? 'btn-tab-active'
                : 'btn-tab-inactive'
            }`}
          >
            Informacje
          </button>
          <button
            onClick={() => setActiveTab('plan')}
            className={`btn-tab ${
              activeTab === 'plan'
                ? 'btn-tab-active'
                : 'btn-tab-inactive'
            }`}
          >
            Plan posiłków
          </button>
          <button
            onClick={() => setActiveTab('supplies')}
            className={`btn-tab ${
              activeTab === 'supplies'
                ? 'btn-tab-active'
                : 'btn-tab-inactive'
            }`}
          >
            Dodatkowe zakupy
          </button>
          <button
            onClick={() => setActiveTab('shopping')}
            className={`btn-tab ${
              activeTab === 'shopping'
                ? 'btn-tab-active'
                : 'btn-tab-inactive'
            }`}
          >
            Lista zakupów
          </button>
        </div>
      </div>

      <div className="flex-grow overflow-auto">
        {activeTab === 'info' && (
          <CruiseInfoTab />
        )}

        {activeTab === 'plan' && (
          <CruiseMenuTab />
        )}

        {activeTab === 'supplies' && (
          <CruiseSuppliesTab />
        )}

        {activeTab === 'shopping' && (
          <ShoppingListTab />
        )}
      </div>
    </div>
  );
}
