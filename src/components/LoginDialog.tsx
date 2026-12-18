import { useState } from 'react';
import { GoogleAuthProvider, signInWithPopup } from '@firebase/auth';
import { X } from 'lucide-react';
import { api, jsonBody, setApiSessionToken, type ApiUser } from '../data/api';
import { firebaseAuth } from '../firebase';

export type StudioUser = ApiUser;

interface LoginDialogProps {
  onClose: () => void;
  onLogin: (user: StudioUser) => void;
}

const googleProvider = new GoogleAuthProvider();

export default function LoginDialog({ onClose, onLogin }: LoginDialogProps) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function signIn() {
    if (busy) return;
    setError('');
    setBusy(true);
    try {
      const googleSignIn = await signInWithPopup(firebaseAuth, googleProvider);
      const idToken = await googleSignIn.user.getIdToken();
      const result = await api<{ token: string; user: StudioUser }>('/auth/firebase', {
        method: 'POST',
        body: jsonBody({ idToken }),
      });
      setApiSessionToken(result.token);
      onLogin(result.user);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'No se pudo iniciar sesión con Google.');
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
        <p>Entra de forma segura con Google. Usaremos el correo verificado de tu cuenta para tus citas y recompensas.</p>
        <div className="google-login-button" aria-busy={busy}>
          <button className="button button-dark" type="button" onClick={() => void signIn()} disabled={busy}>
            {busy ? 'Verificando tu cuenta…' : 'Continuar con Google'} <span aria-hidden="true">↗</span>
          </button>
        </div>
        {busy && <span className="calendar-selected-hint" role="status">Verificando tu cuenta…</span>}
        {error && <span className="form-error" role="alert">{error}</span>}
        <small>Tu contraseña de Google nunca se comparte con VALKYRIAN CLAWS.</small>
      </section>
    </div>
  );
}
