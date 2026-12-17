import { FormEvent, useEffect, useState } from 'react';
import { CalendarDays, Check, Clock3, LockKeyhole, Sparkles } from 'lucide-react';
import type { ServiceId } from '../data/studio';
import { nailSets, services } from '../data/studio';
import { whatsappLink } from '../data/contact';
import { api, type BookingInput } from '../data/api';
import { PromotionService } from '../domain/PromotionService';
import CalendarPicker from './CalendarPicker';
import type { StudioUser } from './LoginDialog';

interface BookingSectionProps {
  user: StudioUser | null;
  bookedDates: string[];
  onRequireLogin: () => void;
  onSubmit: (booking: BookingInput) => Promise<void>;
}

function todayLocal(): string {
  const date = new Date();
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 10);
}

function nextLocalDate(day: string): string {
  const date = new Date(`${day}T12:00:00`);
  date.setDate(date.getDate() + 1);
  return date.toISOString().slice(0, 10);
}

const promotionService = new PromotionService();

export default function BookingSection({ user, bookedDates, onRequireLogin, onSubmit }: BookingSectionProps) {
  const [serviceId, setServiceId] = useState<ServiceId>('sculpted');
  const [setId, setSetId] = useState(nailSets[0].id);
  const [date, setDate] = useState('');
  const [address, setAddress] = useState('');
  const [serviceAreaConfirmed, setServiceAreaConfirmed] = useState(false);
  const [coinsBalance, setCoinsBalance] = useState(0);
  const [depositCreditBs, setDepositCreditBs] = useState(0);
  const [useDepositCredit, setUseDepositCredit] = useState(false);
  const [coinsLoadError, setCoinsLoadError] = useState('');
  const [coinsInput, setCoinsInput] = useState('0');
  const [isGiftReservation, setIsGiftReservation] = useState(false);
  const [allergyTest, setAllergyTest] = useState(false);
  const [message, setMessage] = useState('');
  const [isSuccess, setIsSuccess] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const selectedSet = nailSets.find((set) => set.id === setId) ?? nailSets[0];
  const today = todayLocal();
  const quote = promotionService.quote(selectedSet.id, selectedSet.price, isGiftReservation);
  const hasGiftDiscount = quote.discount > 0;
  const testFee = allergyTest ? 25 : 0;
  const maxCoinsToRedeem = Math.min(coinsBalance, Math.floor(Math.max(0, quote.total - (useDepositCredit ? 0 : 30))));
  const requestedCoins = Number.parseInt(coinsInput, 10);
  const coinsToRedeem = Number.isFinite(requestedCoins)
    ? Math.max(0, Math.min(requestedCoins, maxCoinsToRedeem))
    : 0;
  const totalPrice = quote.total + testFee - coinsToRedeem;
  const formatPrice = (price: number) => new Intl.NumberFormat('es-BO', {
    minimumFractionDigits: hasGiftDiscount ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(price);
  const availableDates = Array.from({ length: 28 }, (_, index) => {
    const date = new Date(`${today}T12:00:00`);
    date.setDate(date.getDate() + index);
    return date.toISOString().slice(0, 10);
  }).filter((day) => {
    const appointmentDate = new Date(`${day}T12:00:00`);
    const weekday = appointmentDate.getDay();
    const nextDay = nextLocalDate(day);
    return day > today
      && weekday >= 1
      && weekday <= (allergyTest ? 4 : 5)
      && !bookedDates.includes(day)
      && (!allergyTest || !bookedDates.includes(nextDay));
  });

  useEffect(() => {
    if (!user) {
      setCoinsBalance(0);
      setDepositCreditBs(0);
      setUseDepositCredit(false);
      setCoinsInput('0');
      setCoinsLoadError('');
      return;
    }
    api<{ coins: number; depositCreditBs: number }>('/loyalty/me')
      .then(({ coins, depositCreditBs: credit }) => {
        setCoinsBalance(coins);
        setDepositCreditBs(credit);
        setUseDepositCredit(false);
        setCoinsLoadError('');
      })
      .catch((error: unknown) => setCoinsLoadError(error instanceof Error ? error.message : 'No se pudo consultar tu saldo.'));
  }, [user]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage('');
    setIsSuccess(false);
    if (!user) {
      onRequireLogin();
      return;
    }
    if (!address.trim()) {
      setMessage('Ingresa la dirección para la atención a domicilio.');
      return;
    }
    if (!serviceAreaConfirmed) {
      setMessage('Confirma que la dirección está en Cercado, Cochabamba.');
      return;
    }
    if (!date) {
      setMessage('Elige una fecha para continuar.');
      return;
    }
    try {
      setIsSubmitting(true);
      await onSubmit({ date, address, serviceId, setId, serviceAreaConfirmed, coinsToRedeem, isGiftReservation, allergyTest, useDepositCredit });
      const secondDate = new Date(`${date}T12:00:00`);
      secondDate.setDate(secondDate.getDate() + 1);
      setMessage(allergyTest
        ? `¡Solicitud recibida! La prueba es el ${new Date(`${date}T12:00:00`).toLocaleDateString('es-BO', { day: 'numeric', month: 'long' })} y el segundo turno el ${secondDate.toLocaleDateString('es-BO', { day: 'numeric', month: 'long' })}, ambos a las 7:00 a. m.`
        : `¡Solicitud recibida para el ${new Date(`${date}T12:00:00`).toLocaleDateString('es-BO', { day: 'numeric', month: 'long' })}! Te esperamos a las 7:00 a. m.`);
      setIsSuccess(true);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'No se pudo completar la reserva.');
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <section className="section booking-section" id="agenda">
      <div className="booking-intro">
        <span className="eyebrow">03 — tu próxima cita</span>
        <h2>Elige tu fecha.<br /><em>Lo demás, es magia.</em></h2>
        <p>Un espacio diario, pensado solo para ti.</p>
        <div className="appointment-note"><CalendarDays size={18} /><span><strong>Un turno al día</strong><br />Lunes a viernes · 7:00 a. m.<br />Atención a domicilio · Cercado</span></div>
        <span className="booking-stamp">only<br /><b>you</b></span>
      </div>
      <form className="booking-card" noValidate onSubmit={submit}>
        <div className="booking-card-top"><span className="eyebrow">reserva privada</span><span className="step-count">TURNO ÚNICO · 7:00 A. M.</span></div>
        <label className="field-label">Elige tu servicio</label>
        <div className="choice-row">
          {services.map((service) => <button type="button" className={`choice-card ${serviceId === service.id ? 'selected' : ''}`} onClick={() => setServiceId(service.id)} key={service.id}>
            <span className="choice-check">{serviceId === service.id && <Check size={12} />}</span>
            <strong>{service.name}</strong>
            <small>{service.id === 'sculpted' ? 'Largo y forma a medida' : 'Refuerzo en tu largo natural'}</small>
          </button>)}
        </div>
        <label className="field-label" htmlFor="nail-set">Tu nivel de diseño</label>
        <div className="set-choice-grid" role="group" aria-label="Elige tu nivel de diseño">
          {nailSets.map((set, index) => <button
            type="button"
            className={`set-choice-card ${setId === set.id ? 'selected' : ''} ${set.featured ? 'featured' : ''}`}
            onClick={() => setSetId(set.id)}
            aria-pressed={setId === set.id}
            key={set.id}
          >
            <span className="set-choice-top"><i>0{index + 1}</i>{set.featured && <span>favorito</span>}</span>
            <strong>{set.name}</strong>
            <small>{set.description}</small>
            <span className="set-choice-price">Bs {set.price}{setId === set.id && <Check size={14} />}</span>
          </button>)}
        </div>
        <label className="gift-promo-toggle">
          <input type="checkbox" checked={isGiftReservation} onChange={(event) => setIsGiftReservation(event.target.checked)} />
          <span><strong>Promo “Regala una cita de uñas”</strong><small>Declaro que soy hombre y reservo esta cita como regalo. 15% de descuento en los sets Intermedio y Exclusivo.</small></span>
        </label>
        <label className="gift-promo-toggle">
          <input type="checkbox" checked={allergyTest} onChange={(event) => {
              const enabled = event.target.checked;
              setAllergyTest(enabled);
              if (enabled && date) {
                const weekday = new Date(`${date}T12:00:00`).getDay();
                if (weekday === 5 || bookedDates.includes(nextLocalDate(date))) setDate('');
              }
          }} />
          <span><strong>Prueba de sensibilidad al acrílico · Bs 25</strong><small>Reserva la prueba y el turno del día siguiente, ambos a las 7:00 a. m. La prueba se aplica en una uña y se observa durante 24 horas. El cargo se cobra una vez.</small></span>
        </label>
        <label className="field-label" htmlFor="home-address">Dirección para la atención a domicilio</label>
        <input id="home-address" className="booking-address" autoComplete="street-address" placeholder="Calle, número, zona y una referencia (Cercado)" value={address} onChange={(event) => setAddress(event.target.value)} required />
        <label className="area-confirmation"><input type="checkbox" checked={serviceAreaConfirmed} onChange={(event) => setServiceAreaConfirmed(event.target.checked)} /><span>Confirmo que mi dirección está dentro de Cercado, Cochabamba.</span></label>
        {user && coinsLoadError && <span className="form-error" role="status">{coinsLoadError}</span>}
        {user && coinsBalance > 0 && <div className="coins-redemption">
          <label htmlFor="coins-redemption">Canjear ValkyrianCoins</label>
          <div className="coins-input-row">
            <input id="coins-redemption" type="number" min="0" max={maxCoinsToRedeem} step="1" value={coinsInput} onChange={(event) => setCoinsInput(event.target.value)} />
            <span>coins = Bs 1 c/u</span>
            <button type="button" onClick={() => setCoinsInput(String(maxCoinsToRedeem))} disabled={maxCoinsToRedeem === 0}>Usar máximo</button>
          </div>
          <small>Tienes {coinsBalance} coins · puedes canjear hasta {maxCoinsToRedeem} coins en esta cita.</small>
        </div>}
        {user && depositCreditBs >= 30 && <label className="area-confirmation">
          <input type="checkbox" checked={useDepositCredit} onChange={(event) => setUseDepositCredit(event.target.checked)} />
          <span>Aplicar Bs 30 de mi crédito de reprogramación al adelanto{depositCreditBs > 30 ? ` · saldo restante Bs ${depositCreditBs - 30}` : ''}.</span>
        </label>}
        <label className="field-label" htmlFor="booking-date">Fecha disponible</label>
        <CalendarPicker value={date} requiresFollowUp={allergyTest} bookedDates={[...bookedDates, ...Array.from({ length: 28 }, (_, index) => {
          const date = new Date(`${today}T12:00:00`);
          date.setDate(date.getDate() + index);
          const day = date.toISOString().slice(0, 10);
          return day <= today || new Date(`${day}T12:00:00`).getDay() === 0 || new Date(`${day}T12:00:00`).getDay() === 6 ? day : '';
        }).filter(Boolean)]} onChange={setDate} />
        {!date && <span className="calendar-selected-hint"><Sparkles size={13} /> Selecciona un día disponible para tu cita</span>}
        {date && <span className="calendar-selected-hint"><Check size={13} /> {new Date(`${date}T12:00:00`).toLocaleDateString('es-BO', { weekday: 'long', day: 'numeric', month: 'long' })} · 7:00 a. m.{allergyTest && ` · segunda cita ${new Date(`${nextLocalDate(date)}T12:00:00`).toLocaleDateString('es-BO', { weekday: 'long', day: 'numeric', month: 'long' })} a las 7:00 a. m.`}</span>}
        {availableDates.length === 0 && <span className="form-error">No hay fechas libres en las próximas cuatro semanas.</span>}
        <div className="booking-summary">
          <span><Clock3 size={15} /> 7:00 a. m. · lunes a viernes</span>
          <strong>
            {hasGiftDiscount && <><del>Bs {selectedSet.price}</del>{' '}</>}
            Bs {formatPrice(totalPrice)}
          </strong>
        </div>
        <div className="booking-deposit">Adelanto para confirmar: <strong>{useDepositCredit ? 'Bs 0 · cubierto con tu crédito' : 'Bs 30'}</strong>{allergyTest ? ' por los dos días' : ''} · si cancelas una cita confirmada, queda como crédito para reprogramar; no hay devolución.</div>
        {message && <div className={isSuccess ? 'form-success' : 'form-error'} role="status">
          {message}
          {isSuccess && <> La solicitud no queda confirmada hasta coordinar el adelanto. <a href={whatsappLink(`Hola, solicité una cita a domicilio para el ${date}. Quiero coordinar el adelanto de Bs 30.`)} target="_blank" rel="noreferrer">Escribir por WhatsApp ↗</a></>}
        </div>}
        <button type="submit" className="button button-dark booking-submit" disabled={isSubmitting || availableDates.length === 0}>
          {user ? isSubmitting ? 'Enviando solicitud…' : 'Solicitar mi turno' : <><LockKeyhole size={15} /> Inicia sesión para reservar</>}
          <span aria-hidden="true">↗</span>
        </button>
        <small className="booking-footnote">Tu solicitud y dirección se guardan de forma privada para coordinar la cita.</small>
      </form>
    </section>
  );
}
