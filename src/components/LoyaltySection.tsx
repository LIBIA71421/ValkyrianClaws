import { useEffect, useState } from 'react';
import { Coins, Sparkles } from 'lucide-react';
import { api } from '../data/api';
import type { StudioUser } from './LoginDialog';

interface LoyaltySectionProps {
  user: StudioUser | null;
  onRequireLogin: () => void;
}

interface LoyaltyTransaction {
  id: string;
  coins: number;
  reason: string;
  createdAt: string;
}

export default function LoyaltySection({ user, onRequireLogin }: LoyaltySectionProps) {
  const [balance, setBalance] = useState(0);
  const [depositCredit, setDepositCredit] = useState(0);
  const [transactions, setTransactions] = useState<LoyaltyTransaction[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!user) {
      setBalance(0);
      setDepositCredit(0);
      setTransactions([]);
      return;
    }
    api<{ coins: number; depositCreditBs: number; transactions: LoyaltyTransaction[] }>('/loyalty/me')
      .then((result) => {
        setBalance(result.coins);
        setDepositCredit(result.depositCreditBs);
        setTransactions(result.transactions);
        setError('');
      })
      .catch((requestError: unknown) => setError(requestError instanceof Error ? requestError.message : 'No se pudo cargar tu saldo.'));
  }, [user]);

  return (
    <section className="loyalty-section" id="fidelidad">
      <div className="loyalty-orbit orbit-one" /><div className="loyalty-orbit orbit-two" />
      <div className="loyalty-copy">
        <span className="eyebrow eyebrow-light">04 — un detalle para ti</span>
        <h2>La belleza<br />también <em>recompensa.</em></h2>
        <p>Tu visita suma. Usa tus ValkyrianCoins como descuento cuando pagues tu servicio.</p>
        <div className="coin-rule"><Coins size={18} /><span>Cada servicio realizado = <strong>10 coins · Bs 10 para canjear</strong></span></div>
      </div>
      <div className="loyalty-card">
        <div className="loyalty-card-head"><span>VALKYRIAN CLAWS</span><Sparkles size={16} /></div>
        <div className="loyalty-card-label">tu saldo disponible</div>
        <div className="coin-total">{user ? balance : '—'} <small>VLC</small></div>
        <div className="loyalty-card-bottom">
          <span>{user ? user.email : 'Inicia sesión para ver tu tarjeta'}</span>
          <span><Coins size={15} /> Bs para canjear</span>
        </div>
        {user && depositCredit > 0 && <p className="loyalty-credit">Crédito para reprogramar: <strong>Bs {depositCredit}</strong></p>}
        {!user && <button className="loyalty-login" onClick={onRequireLogin}>Entrar a mi cuenta ↗</button>}
        {error && <span className="loyalty-error" role="status">{error}</span>}
      </div>
      {user && <div className="loyalty-history">
        <div className="loyalty-history-heading"><h3>Actividad de tu tarjeta</h3><span>{transactions.length} movimientos</span></div>
        {transactions.length === 0
          ? <p>Aquí verás los coins de tus servicios y tus canjes.</p>
          : transactions.slice(0, 5).map((transaction) => <div className="loyalty-transaction" key={transaction.id}>
            <span>{transaction.reason}<small>{new Date(transaction.createdAt).toLocaleDateString('es-BO')}</small></span>
            <strong className={transaction.coins > 0 ? 'coins-earned' : 'coins-spent'}>{transaction.coins > 0 ? '+' : ''}{transaction.coins} VLC</strong>
          </div>)}
      </div>}
    </section>
  );
}
