import { useCallback, useEffect, useState } from 'react';
import { Check, Clock3, Gift, RefreshCw, ShieldCheck, X } from 'lucide-react';
import PageHero from '../components/PageHero';
import { api, jsonBody } from '../data/api';
import { QRCodeSVG } from 'qrcode.react';

interface AdminBooking {
  id: string;
  date: string;
  email: string;
  serviceId: string;
  setId: string;
  address: string;
  price: number;
  deposit: number;
  depositCoveredByCredit?: boolean;
  status: 'requested' | 'confirmed' | 'completed' | 'cancelled';
  visitKind?: 'service' | 'allergy_test' | 'allergy_service';
}

interface AdminGiftCard {
  id: string;
  code: string;
  purchaserEmail: string;
  amount: number;
  status: string;
  expiresAt: string;
}

export default function AdminPage() {
  const [bookings, setBookings] = useState<AdminBooking[]>([]);
  const [giftCards, setGiftCards] = useState<AdminGiftCard[]>([]);
  const [error, setError] = useState('');
  const [pendingId, setPendingId] = useState('');
  const [rewardQr, setRewardQr] = useState('');

  const refresh = useCallback(async () => {
    try {
      const [bookingResult, giftResult] = await Promise.all([
        api<{ bookings: AdminBooking[] }>('/admin/bookings'),
        api<{ giftCards: AdminGiftCard[] }>('/admin/gift-cards'),
      ]);
      setBookings(bookingResult.bookings);
      setGiftCards(giftResult.giftCards);
      setError('');
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'No se pudieron cargar los datos.');
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  async function setBookingStatus(id: string, status: 'confirmed' | 'completed' | 'cancelled') {
    setPendingId(id);
    try {
      const result = await api<{ qrValue?: string }>(`/admin/bookings/${id}/status`, { method: 'PATCH', body: jsonBody({ status }) });
      if (result.qrValue) setRewardQr(result.qrValue);
      await refresh();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'No se pudo actualizar la solicitud.');
    } finally {
      setPendingId('');
    }
  }

  async function activateGiftCard(card: AdminGiftCard) {
    setPendingId(card.id);
    try {
      await api(`/admin/gift-cards/${card.id}/activate`, { method: 'PATCH', body: jsonBody({}) });
      await refresh();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'No se pudo activar la gift card.');
    } finally {
      setPendingId('');
    }
  }

  return (
    <>
      <PageHero eyebrow="acceso privado · Valkyria" title="El estudio," accent="bajo tu control." description="Gestiona solicitudes, confirma adelantos, activa gift cards y acredita coins tras los servicios realizados." number="06" />
      <section className="admin-dashboard">
        <div className="admin-dashboard-heading">
          <div><span className="eyebrow"><ShieldCheck size={13} /> panel de administración</span><h2>Vista general</h2></div>
          <button type="button" className="button button-outline" onClick={() => void refresh()}><RefreshCw size={15} /> Actualizar</button>
        </div>
        {error && <p className="admin-dashboard-error" role="alert">{error}</p>}
        <section className="admin-list-section">
          <div className="admin-section-heading"><h3>Solicitudes de cita</h3><span>{bookings.length} total</span></div>
          {bookings.length === 0 && <p className="admin-empty">Todavía no hay solicitudes. Cuando una clienta reserve aparecerá aquí.</p>}
          <div className="admin-table">
            {bookings.map((booking) => <article className="admin-booking-row" key={booking.id}>
              <div className="admin-booking-date"><strong>{new Date(`${booking.date}T12:00:00`).toLocaleDateString('es-BO', { day: '2-digit', month: 'short' })}</strong><small>7:00 a. m.</small></div>
              <div className="admin-booking-details"><strong>{booking.email}</strong><span>{booking.address} · {booking.serviceId === 'sculpted' ? 'Acrílico esculpido' : 'Baño de acrílico'}</span><small>{booking.visitKind === 'allergy_test' ? 'Prueba de sensibilidad' : booking.visitKind === 'allergy_service' ? 'Servicio tras prueba' : 'Servicio'} · {booking.setId} · Bs {booking.price} · {booking.depositCoveredByCredit ? 'adelanto cubierto con crédito' : `adelanto Bs ${booking.deposit}`}</small></div>
              <span className={`status-pill status-${booking.status}`}>{booking.status === 'requested' ? 'pendiente' : booking.status === 'confirmed' ? 'confirmada' : booking.status === 'completed' ? 'realizada' : 'cancelada'}</span>
              <div className="admin-row-actions">
                {booking.status === 'requested' && <button aria-label="Confirmar adelanto" title="Confirmar adelanto" disabled={pendingId === booking.id} onClick={() => void setBookingStatus(booking.id, 'confirmed')}><Check size={15} /></button>}
                {booking.status === 'confirmed' && <button aria-label="Marcar servicio realizado" title="Marcar servicio realizado" disabled={pendingId === booking.id} onClick={() => void setBookingStatus(booking.id, 'completed')}><Gift size={15} /></button>}
                {!['completed', 'cancelled'].includes(booking.status) && <button aria-label="Cancelar solicitud" title="Cancelar solicitud" disabled={pendingId === booking.id} onClick={() => void setBookingStatus(booking.id, 'cancelled')}><X size={15} /></button>}
              </div>
            </article>)}
          </div>
          <p className="admin-hint"><Clock3 size={14} /> Al confirmar el servicio como realizado, se acreditan automáticamente 10 ValkyrianCoins.</p>
          {rewardQr && <div className="admin-qr-receipt"><QRCodeSVG value={rewardQr} size={88} bgColor="#fff" fgColor="#401f2b" /><span><strong>Recompensa registrada</strong><small>QR firmado para 10 ValkyrianCoins · Mostrar solo desde este panel.</small></span></div>}
        </section>
        <section className="admin-list-section admin-gifts-section">
          <div className="admin-section-heading"><h3>Gift cards</h3><span>{giftCards.length} total</span></div>
          {giftCards.length === 0 && <p className="admin-empty">Las solicitudes de gift card aparecerán aquí.</p>}
          <div className="admin-table">
            {giftCards.map((card) => <article className="admin-booking-row" key={card.id}>
              <div className="admin-booking-date"><strong>Bs {card.amount}</strong><small>{card.code}</small></div>
              <div className="admin-booking-details"><strong>{card.purchaserEmail}</strong><span>Vence el {new Date(card.expiresAt).toLocaleDateString('es-BO')}</span></div>
              <span className={`status-pill status-${card.status === 'active' ? 'completed' : 'requested'}`}>{card.status === 'pending_payment' ? 'pendiente de pago' : card.status}</span>
              {card.status === 'pending_payment' && <button className="activate-gift-button" disabled={pendingId === card.id} onClick={() => void activateGiftCard(card)}>Confirmar pago</button>}
            </article>)}
          </div>
        </section>
      </section>
    </>
  );
}
