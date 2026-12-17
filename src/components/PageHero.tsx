interface PageHeroProps {
  eyebrow: string;
  title: string;
  accent: string;
  description: string;
  number: string;
}

export default function PageHero({ eyebrow, title, accent, description, number }: PageHeroProps) {
  return (
    <section className={`page-hero page-hero-${number}`}>
      <span className="eyebrow">{eyebrow}</span>
      <h1>{title}<br /><em>{accent}</em></h1>
      <p>{description}</p>
      <span className="page-hero-index">{number} / 06</span>
      <span className="page-hero-orb" aria-hidden="true" />
    </section>
  );
}
