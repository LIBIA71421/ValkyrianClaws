import PageHero from '../components/PageHero';
import BookingSection from '../components/BookingSection';
import type { BookingInput } from '../data/api';
import type { StudioUser } from '../components/LoginDialog';

interface BookingPageProps {
  user: StudioUser | null;
  bookedDates: string[];
  onRequireLogin: () => void;
  onSubmit: (booking: BookingInput) => Promise<void>;
}

export default function BookingPage({ user, bookedDates, onRequireLogin, onSubmit }: BookingPageProps) {
  return (
    <>
      <PageHero eyebrow="reserva privada · 03" title="Elige tu fecha." accent="Lo demás, es magia." description="Un turno a domicilio en Cercado. Selecciona tu servicio, tu set y el día que te quede mejor." number="03" />
      <BookingSection user={user} bookedDates={bookedDates} onRequireLogin={onRequireLogin} onSubmit={onSubmit} />
    </>
  );
}
