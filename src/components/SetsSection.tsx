import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { nailSets } from '../data/studio';

export default function SetsSection() {
  return (
    <section className="sets-section" id="sets">
      <div className="sets-heading">
        <span className="eyebrow">encuentra tu acabado</span>
        <h2>Cinco formas<br />de decir <em>“soy yo”.</em></h2>
        <p>Elige tu nivel favorito. Cada diseño se conversa contigo antes de empezar.</p>
        <Link to="/agenda" className="text-link">Ver disponibilidad <ArrowRight size={15} /></Link>
      </div>
      <div className="sets-list">
        {nailSets.map((set, index) => <article className={`set-row ${set.featured ? 'set-featured' : ''}`} key={set.id}>
          <span className="set-number">0{index + 1}</span>
          <div><h3>{set.name}{set.featured && <span className="popular-tag">favorito</span>}</h3><p>{set.description}</p></div>
          <strong>Bs {set.price}</strong>
        </article>)}
      </div>
    </section>
  );
}
