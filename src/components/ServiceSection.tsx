import { ArrowDownRight, Clock3, Sparkles } from 'lucide-react';
import { Link } from 'react-router-dom';
import { services } from '../data/studio';

export default function ServiceSection() {
  return (
    <section className="section services-section" id="servicios">
      <div className="section-heading">
        <div>
          <span className="eyebrow">01 — el ritual</span>
          <h2>Un cuidado que<br /><em>se siente tuyo.</em></h2>
        </div>
        <p>Un momento para bajar el ritmo, elegir cada detalle y salir con las manos que imaginabas.</p>
      </div>
      <div className="service-grid">
        {services.map((service, index) => (
          <article className={`service-card service-card-${index + 1}`} key={service.id}>
            <div className="service-photo">
              <img src={service.image} alt={`Diseño de ${service.name}`} loading="lazy" />
              <span className="photo-index">0{index + 1} / 02</span>
            </div>
            <div className="service-copy">
              <span className="eyebrow">servicio de uñas</span>
              <h3>{service.name}</h3>
              <p>{service.description}</p>
              <ul>{service.steps.map((step) => <li key={step}><Sparkles size={13} />{step}</li>)}</ul>
              <p className="service-tools"><strong>Útiles:</strong> {service.tools}</p>
              <div className="service-bottom">
                <span><Clock3 size={15} />{service.duration}</span>
                <Link to="/agenda" aria-label={`Reservar ${service.name}`}><ArrowDownRight size={20} /></Link>
              </div>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
