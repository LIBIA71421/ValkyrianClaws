import { useState } from 'react';
import { GoogleLogin, GoogleOAuthProvider } from '@react-oauth/google';
import { X } from 'lucide-react';
import { api, jsonBody, setApiSessionToken, type ApiUser } from '../data/api';

export type StudioUser = ApiUser;

interface LoginDialogProps {
  onClose: () => void;
  onLogin: (user: StudioUser) => void;
}

const googleClientId = import.meta.env.VITE_GOOGLE_CLIENT_ID;

export default function LoginDialog({ onClose, onLogin }: LoginDialogProps) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function signIn(credential: string) {
    if (busy) return;
    setError('');
    setBusy(true);
    try {
      const result = await api<{ token: string; user: StudioUser }>('/auth/google', {
        method: 'POST',
        body: jsonBody({ idToken: credential }),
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
        {googleClientId
          ? <div className="google-login-button" aria-busy={busy}>
            <GoogleOAuthProvider clientId={googleClientId}>
              <GoogleLogin
                onSuccess={(response) => {
                  if (response.credential) void signIn(response.credential);
                  else setError('Google no devolvió una credencial. Inténtalo nuevamente.');
                }}
                onError={() => setError('No se pudo completar el acceso con Google. Inténtalo nuevamente.')}
                text="continue_with"
                shape="pill"
                size="large"
                width="300"
                useOneTap={false}
              />
            </GoogleOAuthProvider>
          </div>
          : <span className="form-error" role="status">Google Sign-In todavía necesita configuración.</span>}
        {busy && <span className="calendar-selected-hint" role="status">Verificando tu cuenta…</span>}
        {error && <span className="form-error" role="alert">{error}</span>}
        <small>Tu contraseña de Google nunca se comparte con VALKYRIAN CLAWS.</small>
      </section>
    </div>
  );
}
