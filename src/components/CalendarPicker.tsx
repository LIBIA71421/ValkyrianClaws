import { useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, Check } from 'lucide-react';

interface CalendarPickerProps {
  value: string;
  bookedDates: string[];
  requiresFollowUp?: boolean;
  onChange: (date: string) => void;
}

function localDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function mondayFirstOffset(year: number, month: number): number {
  return (new Date(year, month, 1).getDay() + 6) % 7;
}

export default function CalendarPicker({ value, bookedDates, requiresFollowUp = false, onChange }: CalendarPickerProps) {
  const today = localDateKey(new Date());
  const selectedDate = value ? new Date(`${value}T12:00:00`) : new Date();
  const [month, setMonth] = useState(() => new Date(selectedDate.getFullYear(), selectedDate.getMonth(), 1));
  const days = useMemo(() => {
    const year = month.getFullYear();
    const monthIndex = month.getMonth();
    const offset = mondayFirstOffset(year, monthIndex);
    const count = new Date(year, monthIndex + 1, 0).getDate();
    return [
      ...Array.from({ length: offset }, () => null),
      ...Array.from({ length: count }, (_, index) => new Date(year, monthIndex, index + 1)),
    ];
  }, [month]);
  const currentMonth = new Date(today.slice(0, 7) + '-01T12:00:00');
  const canGoBack = month > currentMonth;

  return (
    <div className="calendar-picker" aria-label="Calendario de citas">
      <div className="calendar-toolbar">
        <button type="button" className="calendar-arrow" aria-label="Mes anterior" disabled={!canGoBack} onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}><ArrowLeft size={16} /></button>
        <strong>{month.toLocaleDateString('es-BO', { month: 'long', year: 'numeric' })}</strong>
        <button type="button" className="calendar-arrow" aria-label="Mes siguiente" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}><ArrowRight size={16} /></button>
      </div>
      <div className="calendar-grid calendar-weekdays" aria-hidden="true">
        {['lu', 'ma', 'mi', 'ju', 'vi', 'sá', 'do'].map((day) => <span key={day}>{day}</span>)}
      </div>
      <div className="calendar-grid">
        {days.map((day, index) => {
          if (!day) return <span className="calendar-empty" key={`empty-${index}`} />;
          const date = localDateKey(day);
          const weekday = day.getDay();
          const nextDate = new Date(day);
          nextDate.setDate(nextDate.getDate() + 1);
          const followUpDate = localDateKey(nextDate);
          const missingFollowUp = requiresFollowUp && (weekday === 5 || bookedDates.includes(followUpDate));
          const isDisabled = date <= today || weekday === 0 || weekday === 6 || bookedDates.includes(date) || missingFollowUp;
          const isSelected = date === value;
          return (
            <button
              type="button"
              key={date}
              disabled={isDisabled}
              aria-label={day.toLocaleDateString('es-BO', { weekday: 'long', day: 'numeric', month: 'long' })}
              aria-pressed={isSelected}
              className={`calendar-day ${isSelected ? 'selected' : ''} ${date === today ? 'today' : ''} ${isDisabled ? 'unavailable' : ''}`}
              onClick={() => onChange(date)}
            >
              {day.getDate()}
              {isSelected && <Check size={11} />}
            </button>
          );
        })}
      </div>
      <div className="calendar-legend"><span><i className="legend-dot available" /> disponible</span><span><i className="legend-dot unavailable-dot" /> ocupado / no disponible</span></div>
    </div>
  );
}
