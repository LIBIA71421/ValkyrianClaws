import { ChangeEvent, useEffect, useState } from 'react';
import { ArrowUpRight, ImagePlus, LockKeyhole, Plus } from 'lucide-react';
import { galleryImages } from '../data/studio';
import { api, apiAssetUrl } from '../data/api';
import type { StudioUser } from './LoginDialog';

interface GallerySectionProps {
  user: StudioUser | null;
  onRequireLogin: () => void;
}

export default function GallerySection({ user, onRequireLogin }: GallerySectionProps) {
  const [uploadedImages, setUploadedImages] = useState<string[]>([]);
  const [uploadMessage, setUploadMessage] = useState('');
  const images = [...uploadedImages, ...galleryImages];

  useEffect(() => {
    api<{ images: Array<{ url: string }> }>('/media')
      .then(({ images: savedImages }) => setUploadedImages(savedImages.map((image) => apiAssetUrl(image.url))))
      .catch(() => setUploadMessage('No se pudieron cargar las fotos guardadas.'));
  }, []);

  async function addImage(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    if (!files.length) return;
    event.target.value = '';
    if (files.length > 8) {
      setUploadMessage('Puedes subir hasta ocho fotos por vez.');
      return;
    }
    if (files.some((file) => !['image/jpeg', 'image/png', 'image/webp'].includes(file.type))) {
      setUploadMessage('Selecciona fotos JPG, PNG o WebP.');
      return;
    }
    if (files.some((file) => file.size > 1_500_000)) {
      setUploadMessage('Cada foto puede pesar hasta 1.5 MB.');
      return;
    }
    const formData = new FormData();
    files.forEach((file) => formData.append('images', file));
    try {
      const { images: savedImages } = await api<{ images: Array<{ url: string }> }>('/admin/media', { method: 'POST', body: formData });
      setUploadedImages((current) => [...savedImages.map((image) => apiAssetUrl(image.url)), ...current]);
      setUploadMessage(`${savedImages.length} foto(s) agregada(s) a la galería.`);
    } catch (error) {
      setUploadMessage(error instanceof Error ? error.message : 'No se pudieron guardar las fotos.');
    }
  }

  return (
    <section className="section gallery-section" id="galeria">
      <div className="gallery-heading">
        <div><span className="eyebrow">02 — inspiración real</span><h2>Ideas que llevan<br /><em>tu nombre.</em></h2></div>
        <p>Diseños para guardar, mezclar y hacer tuyos. Cada set se adapta a tu estilo.</p>
        {user?.isAdmin
          ? <label className="button button-outline upload-button"><ImagePlus size={16} /> Añadir fotos<input type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={addImage} /></label>
          : <button className="gallery-admin-link" onClick={onRequireLogin}><LockKeyhole size={14} /> {user ? 'Acceso de administradora' : '¿Eres Valkyria?'} <ArrowUpRight size={14} /></button>}
      </div>
      <div className="gallery-grid">
        {images.slice(0, 8).map((image, index) => <figure className={`gallery-tile gallery-tile-${index + 1}`} key={`${image}-${index}`}>
          <img src={image} alt={`Inspiración de nail art ${index + 1}`} loading="lazy" />
          <figcaption><span>nail art · inspiración</span><span>0{index + 1} <ArrowUpRight size={14} /></span></figcaption>
        </figure>)}
        {images.length === 0 && <div className="gallery-empty"><Plus size={24} /><span>Tus diseños pronto estarán aquí.</span></div>}
      </div>
      {uploadMessage && <span className="upload-hint" role="status">{uploadMessage}</span>}
    </section>
  );
}
