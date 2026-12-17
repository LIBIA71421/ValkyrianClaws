import { ArrowDown, ArrowRight, Sparkles } from 'lucide-react';
import { Link } from 'react-router-dom';
import { services } from '../data/studio';

export default function HomePage() {
  return (
    <>
      <section className="hero hero-home">
        <div className="hero-grain" />
        <div className="hero-content">
          <div className="hero-label"><span /> nail art, elevated</div>
          <h1>Tu esencia.<br /><em>En cada detalle.</em></h1>
          <p>Un estudio a domicilio para expresarte, jugar con tu estilo y llevar tu próxima idea en las manos.</p>
          <div className="hero-actions">
            <Link className="button button-dark" to="/agenda">Reserva tu momento <ArrowRight size={16} /></Link>
            <Link className="text-link" to="/servicios">Descubre el estudio <ArrowDown size={15} /></Link>
          </div>
          <div className="hero-meta"><span>NAIL ART, A DOMICILIO</span><i /><span>CERCADO · COCHABAMBA</span></div>
        </div>
        <div className="hero-art hero-photo-art">
          <img src={services[0].image} alt="Diseño de uñas de acrílico esculpido" />
          <span className="art-caption">tu próximo diseño, a medida</span>
        </div>
        <div className="hero-side-note">BEAUTY IS<br />IN THE DETAILS</div>
        <Link className="scroll-cue" to="/servicios"><span>explora el estudio</span><ArrowDown size={14} /></Link>
        <span className="hero-image-note">HECHO PARA TUS MANOS</span>
      </section>
      <section className="promo-strip" id="promos">
        <div className="promo-star"><Sparkles size={21} /></div>
        <span className="eyebrow">promo “regala una cita de uñas”</span>
        <p>15% menos en sets <em>Intermedio y Exclusivo.</em></p>
        <span className="promo-note">Para reservas de regalo realizadas por hombres</span>
        <Link to="/agenda" aria-label="Ver agenda"><ArrowRight size={18} /></Link>
      </section>
      <section className="home-services">
        <div className="home-services-heading">
          <span className="eyebrow">tu ritual comienza aquí</span>
          <h2>Un poco de cuidado.<br /><em>Mucho de ti.</em></h2>
          <Link className="text-link" to="/servicios">Conoce los servicios <ArrowRight size={15} /></Link>
        </div>
        <div className="home-service-cards">
          {services.map((service, index) => <Link className={`home-service-card home-service-${index + 1}`} to="/servicios" key={service.id}>
            <img src={service.image} alt={service.name} />
            <span className="home-service-index">0{index + 1} · SERVICIO</span>
            <span className="home-service-title">{service.name}<ArrowRight size={17} /></span>
          </Link>)}
        </div>
      </section>
      <section className="home-mantra"><span>✳</span><p>Un diseño para ver.<br /><em>Una sensación para llevar.</em></p><Link className="button button-dark" to="/galeria">Encuentra inspiración <ArrowRight size={15} /></Link></section>
    </>
  );
}
