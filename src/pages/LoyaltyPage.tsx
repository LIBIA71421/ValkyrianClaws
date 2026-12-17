import PageHero from '../components/PageHero';
import LoyaltySection from '../components/LoyaltySection';
import type { StudioUser } from '../components/LoginDialog';

interface LoyaltyPageProps {
  user: StudioUser | null;
  onRequireLogin: () => void;
}

export default function LoyaltyPage({ user, onRequireLogin }: LoyaltyPageProps) {
  return (
    <>
      <PageHero eyebrow="un detalle para ti · 04" title="La belleza" accent="también recompensa." description="Cada servicio realizado suma coins para canjear como descuento cuando pagues tu próxima visita." number="04" />
      <LoyaltySection user={user} onRequireLogin={onRequireLogin} />
    </>
  );
}
