import PageHero from '../components/PageHero';
import ServiceSection from '../components/ServiceSection';
import SetsSection from '../components/SetsSection';

export default function ServicesPage() {
  return (
    <>
      <PageHero eyebrow="el ritual · 01" title="Un cuidado que" accent="se siente tuyo." description="Conoce cada servicio, cómo se realiza y elige el nivel de diseño que mejor va contigo." number="01" />
      <ServiceSection />
      <SetsSection />
    </>
  );
}
