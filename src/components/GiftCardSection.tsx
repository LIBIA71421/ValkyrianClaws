import { useState } from 'react';
import { ArrowUpRight, Gift, Sparkles } from 'lucide-react';
import { api, jsonBody } from '../data/api';
import { whatsappLink } from '../data/contact';
import GiftCardHistory from './GiftCardHistory';
import type { StudioUser } from './LoginDialog';

interface GiftCardSectionProps {
  user: StudioUser | null;
  onRequireLogin: () => void;
}

const giftAmounts = [100, 200, 300];

export default function GiftCardSection({ user, onRequireLogin }: GiftCardSectionProps) {
  const [receipt, setReceipt] = useState('');
  const [busyAmount, setBusyAmount] = useState<number | null>(null);
  const [historyRevision, setHistoryRevision] = useState(0);

  async function selectGift(amount: number) {
    if (!user) {
      onRequireLogin();
      return;
    }
    setBusyAmount(amount);
    try {
      const { giftCard } = await api<{ giftCard: { code: string; amount: number; expiresAt: string } }>('/gift-cards', {
        method: 'POST',
        body: jsonBody({ amount }),
      });
      setReceipt(giftCard.code);
      setHistoryRevision((revision) => revision + 1);
    } catch (error) {
      setReceipt(error instanceof Error ? error.message : 'No se pudo solicitar la gift card.');
    } finally {
      setBusyAmount(null);
    }
  }

  return (
    <section className="section gifts-section" id="regalos">
      <div className="gifts-heading">
        <div><span className="eyebrow">05 — un regalo especial</span><h2>Para su próximo<br /><em>momento favorito.</em></h2></div>
        <p>Regala un ratito para ella. Elige el valor y deja que escoja su diseño preferido. Cada gift card tiene una vigencia de 3 meses.</p>
      </div>
      <div className="gift-grid">
        {giftAmounts.map((amount, index) => <article className={`gift-card gift-card-${index + 1}`} key={amount}>
          <div className="gift-card-top"><span>VALKYRIAN CLAWS</span><Gift size={19} /></div>
          <div className="gift-card-mid"><span>un regalo de belleza</span><strong>Bs {amount}</strong><i>VOUCHER · {String(index + 1).padStart(2, '0')} · VÁLIDA 3 MESES</i></div>
          <button onClick={() => selectGift(amount)} disabled={busyAmount === amount}>{busyAmount === amount ? 'Solicitando…' : 'Solicitar tarjeta'} <ArrowUpRight size={15} /></button>
          <Sparkles className="gift-sparkle" size={24} />
        </article>)}
      </div>
      <GiftCardHistory user={user} onRequireLogin={onRequireLogin} refreshKey={historyRevision} />
      {receipt && <div className="receipt-notice" role="status"><Sparkles size={17} />
        {receipt.startsWith('VC-')
          ? <>Solicitud <strong>{receipt}</strong> creada · pendiente de pago. <a href={whatsappLink(`Hola, solicité una gift card (${receipt}). Quiero coordinar el pago.`)} target="_blank" rel="noreferrer">Coordinar por WhatsApp ↗</a></>
          : receipt}
      </div>}
    </section>
  );
}
