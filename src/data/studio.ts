export type ServiceId = 'sculpted' | 'overlay';

export interface StudioService {
  id: ServiceId;
  name: string;
  description: string;
  duration: string;
  steps: string[];
  tools: string;
  image: string;
}

export interface NailSet {
  id: string;
  name: string;
  price: number;
  description: string;
  featured?: boolean;
}

const workImages = Object.entries(
  import.meta.glob<string>('/bibblioteca/mis trabajos/*.jpeg', {
    eager: true,
    query: '?url',
    import: 'default',
  }),
);

function requiredWorkImage(fileName: string): string {
  const image = workImages.find(([path]) => path.endsWith(`/${fileName}`))?.[1];
  if (!image) throw new Error(`No se encontró la foto de referencia: ${fileName}`);
  return image;
}

export const services: StudioService[] = [
  {
    id: 'sculpted',
    name: 'Acrílico esculpido',
    description: 'Extensión personalizada, construida a mano para acompañar la forma y el estilo que imaginas.',
    duration: '2 h 30 min aprox.',
    steps: ['Preparación y cuidado de la uña natural', 'Estructura y forma esculpida', 'Color, diseño y sellado'],
    tools: 'Herramientas de manicura y materiales de aplicación para acrílico.',
    image: requiredWorkImage('acrilico esculpido transparente 1.jpeg'),
  },
  {
    id: 'overlay',
    name: 'Baño de acrílico',
    description: 'Una capa de estructura y protección sobre tu largo natural, con un acabado delicado y duradero.',
    duration: '1 h 45 min aprox.',
    steps: ['Preparación suave de la uña natural', 'Refuerzo y nivelación con acrílico', 'Color, diseño y sellado'],
    tools: 'Herramientas de manicura y materiales de aplicación para baño acrílico.',
    image: requiredWorkImage('banio de acrilico transparente 1.jpeg'),
  },
];

export const nailSets: NailSet[] = [
  { id: 'basic', name: 'Básico', price: 100, description: 'Colores lisos y cromados' },
  { id: 'standard', name: 'Estándar', price: 150, description: 'Francesas, decoraciones simples y ojo de gato' },
  { id: 'premium', name: 'Premium', price: 200, description: 'Decoración en varias uñas, charms y baby boomer', featured: true },
  { id: 'intermediate', name: 'Intermedio', price: 250, description: 'Decoración en varias uñas, relieves y charms' },
  { id: 'exclusive', name: 'Exclusivo', price: 300, description: 'Diseños complejos, muchos charms, relieves y mano alzada' },
];

export const galleryImages = Object.values(
  import.meta.glob<string>('/bibblioteca/disenios/*.jpeg', {
    eager: true,
    query: '?url',
    import: 'default',
  }),
);
