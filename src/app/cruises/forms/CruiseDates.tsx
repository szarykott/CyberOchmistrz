import { cruiseDuration, formatDuration } from '../cruiseDates';

type Props = {
  startDate: string;
  endDate: string;
  onChange: React.ChangeEventHandler<HTMLInputElement>;
};

export default function CruiseDates({ startDate, endDate, onChange }: Props) {
  const duration = cruiseDuration(startDate, endDate);
  return (
    <>
      <div>
        <label htmlFor="startDate" className="form-label">Data rozpoczęcia</label>
        <input type="date" id="startDate" name="startDate" required
          value={startDate} onChange={onChange} className="input-field input-field-valid" />
      </div>
      <div>
        <label htmlFor="endDate" className="form-label">Data zakończenia</label>
        <input type="date" id="endDate" name="endDate" required min={startDate || undefined}
          value={endDate} onChange={onChange} className="input-field input-field-valid" />
        <p aria-live="polite">
          {duration > 0 && `Długość rejsu: ${formatDuration(duration)}`}
          {startDate && endDate && !duration && (
            <span className="error-text">Data zakończenia nie może poprzedzać daty rozpoczęcia.</span>
          )}
        </p>
      </div>
    </>
  );
}
