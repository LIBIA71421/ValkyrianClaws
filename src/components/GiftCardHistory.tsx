import { useEffect, useState } from 'react';
import { Check, Clock3, RefreshCw, TicketCheck } from 'lucide-react';
import { api } from '../data/api';
import type { StudioUser } from './LoginDialog';

interface GiftCardRecord {
  id: string;
  code: string;
  amount: number;
  status: string;
  created_at?: string;
  createdAt?: string;
  expires_at?: string;
  expiresAt?: string;
}

interface GiftCardHistoryProps {
  user: StudioUser | null;
  onRequireLogin: () => void;
  refreshKey: number;
}

const statusLabels: Record<string, string> = {
  pending_payment: 'Pago pendiente',
  active: 'Disponible',
  redeemed: 'Canjeada',
  expired: 'Vencida',
};

function formattedDate(value?: string): string {
  if (!value) return 'Fecha no disponible';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? 'Fecha no disponible'
    : date.toLocaleDateString('es-BO', { day: 'numeric', month: 'short', year: 'numeric' });
}

export default function GiftCardHistory({ user, onRequireLogin, refreshKey }: GiftCardHistoryProps) {
  const [cards, setCards] = useState<GiftCardRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    let active = true;
    if (!user) {
      setCards([]);
      setError('');
      setLoading(false);
      return () => { active = false; };
    }

    setLoading(true);
    setError('');
    api<{ giftCards: GiftCardRecord[] }>('/gift-cards/mine')
      .then(({ giftCards }) => { if (active) setCards(giftCards); })
      .catch((requestError: unknown) => {
        if (active) setError(requestError instanceof Error ? requestError.message : 'No se pudieron cargar tus gift cards.');
      })
      .finally(() => { if (active) setLoading(false); });

    return () => { active = false; };
  }, [user, refreshKey, revision]);

  return (
    <section className="gift-purchase-history" aria-labelledby="gift-history-title" aria-busy={loading}>
      <div className="gift-history-heading">
        <div>
          <span className="eyebrow">tu colección</span>
          <h3 id="gift-history-title">Mis gift cards</h3>
        </div>
        {user && <button className="gift-history-refresh" type="button" onClick={() => setRevision((value) => value + 1)} aria-label="Actualizar mis gift cards" disabled={loading}>
          <RefreshCw size={15} /><span>Actualizar</span>
        </button>}
      </div>
      {!user
        ? <div className="gift-history-empty">
          <p>Inicia sesión para consultar tus compras y códigos de regalo.</p>
          <button className="button button-outline" type="button" onClick={onRequireLogin}>Entrar a mi cuenta <span aria-hidden="true">↗</span></button>
        </div>
        : loading
          ? <p className="gift-history-message" role="status">Cargando tus compras…</p>
          : error
            ? <p className="gift-history-error" role="alert">{error}</p>
            : cards.length === 0
              ? <p className="gift-history-message">Tus tarjetas compradas aparecerán aquí. Después de confirmar el pago, también verás su código y estado.</p>
              : <div className="gift-purchase-list">
                {cards.map((card) => {
                  const status = statusLabels[card.status] ?? 'En revisión';
                  const isActive = card.status === 'active';
                  const isPending = card.status === 'pending_payment';
                  return (
                    <article className={`gift-purchase-card ${isActive ? 'is-active' : ''}`} key={card.id}>
                      <div className="gift-purchase-top">
                        <span className="gift-purchase-icon">{isActive ? <Check size={17} /> : isPending ? <Clock3 size={17} /> : <TicketCheck size={17} />}</span>
                        <div className="gift-purchase-title"><strong>Gift card · Bs {card.amount}</strong><span>Solicitada {formattedDate(card.createdAt ?? card.created_at)}</span></div>
                        <span className={`gift-purchase-status ${isActive ? 'status-active' : isPending ? 'status-pending' : 'status-other'}`}>{status}</span>
                      </div>
                      {isActive && <div className="gift-purchase-code">
                        <span>CÓDIGO DE REGALO</span>
                        <strong>{card.code}</strong>
                      </div>}
                      <div className="gift-purchase-footer">
                        <span>{isPending ? 'Coordina el pago para activar tu tarjeta.' : isActive ? 'Lista para usar · válida hasta ' : 'Vigencia hasta '}{formattedDate(card.expiresAt ?? card.expires_at)}</span>
                        {isActive && <span className="gift-purchase-progress" aria-label="Pago confirmado; gift card activa"><i /></span>}
                      </div>
                    </article>
                  );
                })}
              </div>}
    </section>
  );
}
