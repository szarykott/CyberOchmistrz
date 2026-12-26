'use client';

import { useCookbook } from '@/app/cookbook/CookbookProvider';
import { useState } from 'react';
import type { Crew } from '../../../model/cruise/crew';
import { useRouter } from 'next/navigation';
import CruiseDates from '../forms/CruiseDates';
import { cruiseDuration, cruiseEnd } from '../cruiseDates';
import CrewEditor from '../forms/CrewEditor';
import { useCruise } from '@/app/cruises/CruiseProvider';

export default function EditCruiseForm() {
  const { book, available } = useCookbook();
  const router = useRouter();
  const { cruise, setCruise } = useCruise();
  const [isSaving, setIsSaving] = useState(false);

  const [formData, setFormData] = useState<{
    name: string;
    endDate: string;
    crew: Crew;
    startDate: string;
  }>(() => ({
    name: cruise.name,
    endDate: cruise.startDate ? cruiseEnd(cruise.startDate, cruise.duration) : '',
    crew: cruise.crew.forEditing(),
    startDate: cruise.startDate || '',
  }));
  const [errors, setErrors] = useState({
    name: '',
    crewMembers: '',
  });

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;

    setFormData((prev) => ({
      ...prev,
      [name]: value,
    }));

    if (errors[name as keyof typeof errors]) {
      setErrors((prev) => ({
        ...prev,
        [name]: '',
      }));
    }
  };

  const handleCrewChange = (crew: Crew) => {
    setFormData((prev) => ({ ...prev, crew }));
    if (errors.crewMembers) {
      setErrors((prev) => ({ ...prev, crewMembers: '' }));
    }
  };

  const validateForm = () => {
    const newErrors = { name: '', crewMembers: '' };
    if (!formData.name.trim()) {
      newErrors.name = 'Nazwa rejsu jest wymagana';
    }
    if (formData.crew.members.length < 1) {
      newErrors.crewMembers = 'Dodaj przynajmniej jednego załoganta';
    }
    setErrors(newErrors);
    return !Object.values(newErrors).some((e) => e !== '');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    const duration = cruiseDuration(formData.startDate, formData.endDate);
    if (isSaving || !duration || !validateForm()) {
      return;
    }

    if (
      duration < cruise.duration &&
      cruise.willLengthReductionRemoveRecipes(duration)
    ) {
      const confirmed = confirm(
        'Zmniejszenie długości rejsu spowoduje usunięcie przepisów z usuniętych dni. Czy chcesz kontynuować?',
      );
      if (!confirmed) {
        return;
      }
    }

    setIsSaving(true);
    try {
      await setCruise(current => {
        return current
          .rename(formData.name)
          .changeDuration(duration)
          .replaceCrew(formData.crew, available ? book : undefined)
          .changeStartDate(formData.startDate);
      });
    } catch {
      return;
    } finally {
      setIsSaving(false);
    }

    router.push(`/cruises?id=${cruise.id}`);
  };

  return (
    <div className="container-centered container-max-w-sm p-6 container-white">
      <h1 className="heading-primary mb-6">Edytuj rejs</h1>

      <form onSubmit={handleSubmit} className="space-y-form">
        <div>
          <label htmlFor="name" className="form-label">
            Nazwa rejsu
          </label>
          <input
            type="text"
            id="name"
            name="name"
            value={formData.name}
            onChange={handleChange}
            className={`input-field ${
              errors.name ? 'input-field-error' : 'input-field-valid'
            }`}
          />
          {errors.name && <p className="error-text">{errors.name}</p>}
        </div>

        <CruiseDates
          startDate={formData.startDate}
          endDate={formData.endDate}
          onChange={handleChange}
        />

        <div>
          <label className="form-label">Załoga</label>
          <CrewEditor allowExclusions={!!cruise.cookbookId}
            crew={formData.crew}
            onChange={handleCrewChange}
          />
          {errors.crewMembers && (
            <p className="error-text">{errors.crewMembers}</p>
          )}
        </div>

        <div className="flex gap-4 pt-4">
          <button type="submit" className="btn-primary" disabled={isSaving}>
            Zapisz zmiany
          </button>
          <button
            type="button"
            onClick={() => router.push(`/cruises?id=${cruise.id}`)}
            className="btn-secondary"
          >
            Anuluj
          </button>
        </div>
      </form>
    </div>
  );
}
