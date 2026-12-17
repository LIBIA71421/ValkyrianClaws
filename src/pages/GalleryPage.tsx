import PageHero from '../components/PageHero';
import GallerySection from '../components/GallerySection';
import type { StudioUser } from '../components/LoginDialog';

interface GalleryPageProps {
  user: StudioUser | null;
  onRequireLogin: () => void;
}

export default function GalleryPage({ user, onRequireLogin }: GalleryPageProps) {
  return (
    <>
      <PageHero eyebrow="moodboard · 02" title="Guarda la idea." accent="Hazla tuya." description="Inspiración para conversar, combinar con tu estilo y hacer realidad en tu próxima cita." number="02" />
      <GallerySection user={user} onRequireLogin={onRequireLogin} />
    </>
  );
}
