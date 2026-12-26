'use client';

import { cruiseEnd, formatCruiseDate, formatDuration } from '../cruiseDates';
import { useState } from 'react';
import { cruiseRepository } from '../../../data/cruiseRepository';
import { useRouter } from 'next/navigation';
import { DIET_REGISTRY, CrewMember } from '../../../model/cruise/crew';
import type { SupplyCatalog } from '@/model/cookbook/supply';
import { useCruise } from '@/app/cruises/CruiseProvider';

export default function CruiseInfoTab() {
  const router = useRouter();
  const [showMembers, setShowMembers] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const { cruise } = useCruise()

  const handleDelete = async () => {
    if (isDeleting || !confirm('Czy na pewno chcesz usunąć ten rejs?')) return;
    setIsDeleting(true);
    setDeleteError('');
    try {
      await cruiseRepository.delete(cruise.id);
      router.push('/cruises');
    } catch {
      setDeleteError('Nie udało się usunąć rejsu');
    } finally {
      setIsDeleting(false);
    }
  };

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString();
  };

  const vegCount = cruise.crew.members.filter((m) => m.diet === 'vegetarian').length;
  const veganCount = cruise.crew.members.filter((m) => m.diet === 'vegan').length;
  const omnivoreRemainder = cruise.crew.members.filter((m) => m.diet === 'omnivore').length;

  return (
    <div className="content-padding">
      <div className="info-grid">
        <div className="info-card">
          <h2 className="info-card-title">Informacje podstawowe</h2>
          <div className="info-details">
            <div className="info-detail-row">
              <span className="info-detail-label">Utworzono:</span>
              <span>{formatDate(cruise.dateCreated)}</span>
            </div>
            <div className="info-detail-row">
              <span className="info-detail-label">Ostatnia modyfikacja:</span>
              <span>{formatDate(cruise.dateModified)}</span>
            </div>
          </div>
        </div>

        <div className="info-card">
          <h2 className="info-card-title">Parametry rejsu</h2>
          <div className="info-details">
            {cruise.startDate && (
              <div className="info-detail-row">
                <span className="info-detail-label">Data rozpoczęcia:</span>
                <span>{formatCruiseDate(cruise.startDate)}</span>
              </div>
            )}
            {cruise.startDate && (
              <div className="info-detail-row">
                <span className="info-detail-label">Data zakończenia:</span>
                <span>{formatCruiseDate(cruiseEnd(cruise.startDate, cruise.duration))}</span>
              </div>
            )}
            <div className="info-detail-row">
              <span className="info-detail-label">Długość rejsu:</span>
              <span>{formatDuration(cruise.duration)}</span>
            </div>
            <div className="info-detail-row">
              <span className="info-detail-label">Załoga:</span>
              <span>{cruise.crew.members.length} osób</span>
            </div>
          </div>
          {cruise.crew.members.length > 0 && (
            <div className="mt-2 flex flex-col gap-1">
              {omnivoreRemainder > 0 && (
                <span className="text-sm">• {omnivoreRemainder} wszystkożernych</span>
              )}
              {vegCount > 0 && (
                <span className="text-sm">• {vegCount} wegetarian</span>
              )}
              {veganCount > 0 && (
                <span className="text-sm">• {veganCount} wegan</span>
              )}
              <button
                type="button"
                onClick={() => setShowMembers((s) => !s)}
                className="text-link text-sm text-left mt-1"
              >
                {showMembers
                  ? 'Ukryj członków załogi ▲'
                  : 'Pokaż członków załogi ▼'}
              </button>
              {showMembers && (
                <ul className="mt-1 pl-2 space-y-0.5">
                  {cruise.crew.members.map((m, i) => (
                    <li key={m.id || i} className="text-sm text-muted">
                      {describeMember(m, cruise.catalog)}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      </div>

      {deleteError && <p role="alert" className="error-text">{deleteError}</p>}
      <div className="mt-4 md:mt-6 flex justify-end gap-3">
        <button
          onClick={() => router.push(`/cruises/edit?id=${cruise.id}`)}
          className="btn-small btn-secondary"
        >
          Edytuj rejs
        </button>
        <button onClick={handleDelete} className="btn-small btn-remove" disabled={isDeleting}>
          Usuń rejs
        </button>
      </div>
    </div>
  );
}

function describeMember(member: CrewMember, supplyCatalog: SupplyCatalog): string {
  const name = member.name?.trim() ?? '';
  const dietLabel = `Dieta ${DIET_REGISTRY[member.diet].labelLong}`;

  if (!member.excludedSupplies || member.excludedSupplies.length === 0) {
    return `${name} — ${dietLabel}`;
  }

  const exclusionNames = member.excludedSupplies
    .map(id => supplyCatalog.getById(id)?.name ?? id)
    .join(', ');

  return `${name} — ${dietLabel}, wykluczone składniki: ${exclusionNames}`;
}
