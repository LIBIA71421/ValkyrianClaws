import { FormEvent, useState } from 'react';
import { X } from 'lucide-react';
import { api, jsonBody, type ApiUser } from '../data/api';

export type StudioUser = ApiUser;

interface LoginDialogProps {
  onClose: () => void;
  onLogin: (user: StudioUser) => void;
}

export default function LoginDialog({ onClose, onLogin }: LoginDialogProps) {
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [developmentCode, setDevelopmentCode] = useState('');
  const [codeRequested, setCodeRequested] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const normalizedEmail = email.trim().toLowerCase();
    setError('');
    setBusy(true);
    try {
      if (!codeRequested) {
        const result = await api<{ message: string; developmentCode?: string }>('/auth/request-code', {
          method: 'POST',
          body: jsonBody({ email: normalizedEmail }),
        });
        setDevelopmentCode(result.developmentCode ?? '');
        setCodeRequested(true);
      } else {
        const result = await api<{ user: StudioUser }>('/auth/verify-code', {
          method: 'POST',
          body: jsonBody({ email: normalizedEmail, code }),
        });
        onLogin(result.user);
      }
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'No se pudo iniciar sesión.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <section className="dialog-card" role="dialog" aria-modal="true" aria-labelledby="login-title">
        <button className="icon-button dialog-close" onClick={onClose} aria-label="Cerrar"><X size={18} /></button>
        <span className="eyebrow">bienvenida al estudio</span>
        <h2 id="login-title">Tu espacio,<br /><em>tu momento.</em></h2>
        <p>{codeRequested ? 'Te enviamos un código de un solo uso. Ingrésalo aquí para verificar tu correo.' : 'Te enviaremos un código de un solo uso para verificar tu correo y acceder a tus citas.'}</p>
        <form onSubmit={submit} className="stack-form">
          <label htmlFor="login-email">Correo electrónico</label>
        <input id="login-email" type="email" autoComplete="email" placeholder="tu@correo.com" value={email} onChange={(event) => setEmail(event.target.value)} required readOnly={codeRequested} />
        {codeRequested && <>
          <label htmlFor="login-code">Código de seis dígitos</label>
          <input id="login-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="000000" value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, ''))} required />
          {developmentCode && <small className="dev-code-note">Modo local — código de prueba: <strong>{developmentCode}</strong></small>}
        </>}
          {error && <span className="form-error" role="alert">{error}</span>}
        <button className="button button-dark" type="submit" disabled={busy}>{busy ? 'Un momento…' : codeRequested ? 'Verificar y entrar' : 'Enviar código'} <span aria-hidden="true">↗</span></button>
        </form>
        <small>El código vence en 10 minutos. En desarrollo aparece aquí; producción lo envía por correo.</small>
      </section>
    </div>
  );
}
