'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import CruiseSuppliesTab from './supplies/CruiseSuppliesTab';
import ShoppingListTab from './supplies/ShoppingListTab';
import CruiseMenuTab from './mealPlan/CruiseMenuTab';
import CruiseInfoTab from './details/CruiseInfoTab';
import { useCruise } from './CruiseProvider';

export default function CruiseDetail() {
  const router = useRouter();
  const { cruise } = useCruise();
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
