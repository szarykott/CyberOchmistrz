'use client';


import { useState } from 'react';
import { cruiseRepository } from '../../../data/cruiseRepository';
import { useRouter } from 'next/navigation';
import { Crew } from '../../../model/cruise/crew';
import { Cruise } from '../../../model/cruise'
import CruiseDates from '../forms/CruiseDates';
import { cruiseDuration } from '../cruiseDates';
import CrewEditor from '../forms/CrewEditor';

export default function AddCruiseForm() {

  const router = useRouter();
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [formData, setFormData] = useState<{
    name: string;
    endDate: string;
    crew: Crew;
    startDate: string;
  }>(() => ({
    name: '',
    endDate: '',
    crew: Crew.fromMembers([]),
    startDate: '',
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
    return !Object.values(newErrors).some((error) => error !== '');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    const duration = cruiseDuration(formData.startDate, formData.endDate);
    if (isSaving || !duration || !validateForm()) {
      return;
    }

    const newCruise = Cruise.createNew(
      formData.name,
      duration,
      formData.crew,
      undefined,
      undefined,
      formData.startDate,
    );

    setIsSaving(true);
    setSaveError('');
    try {
      await cruiseRepository.save(newCruise);
      router.push('/cruises');
    } catch {
      setSaveError('Nie udało się zapisać rejsu');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="container-centered container-max-w-sm p-6 container-white">
      <h1 className="heading-primary mb-6">Dodaj nowy rejs</h1>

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
          <CrewEditor
            crew={formData.crew}
            onChange={handleCrewChange}
          />
          {errors.crewMembers && (
            <p className="error-text">{errors.crewMembers}</p>
          )}
        </div>

        {saveError && <p role="alert" className="error-text">{saveError}</p>}
        <div className="flex gap-4 pt-4">
          <button type="submit" className="btn-primary" disabled={isSaving}>
            Zapisz rejs
          </button>
          <button
            type="button"
            onClick={() => router.push('/cruises')}
            className="btn-secondary"
          >
            Anuluj
          </button>
        </div>
      </form>
    </div>
  );
}
