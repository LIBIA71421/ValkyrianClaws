import PageHero from '../components/PageHero';
import GiftCardSection from '../components/GiftCardSection';
import type { StudioUser } from '../components/LoginDialog';

interface GiftsPageProps {
  user: StudioUser | null;
  onRequireLogin: () => void;
}

export default function GiftsPage({ user, onRequireLogin }: GiftsPageProps) {
  return (
    <>
      <PageHero eyebrow="un regalo especial · 05" title="Un momento" accent="solo para ella." description="Elige el valor de la gift card, coordina el pago por WhatsApp y regala belleza por tres meses." number="05" />
      <GiftCardSection user={user} onRequireLogin={onRequireLogin} />
    </>
  );
}
