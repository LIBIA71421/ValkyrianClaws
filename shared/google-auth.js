import { createRemoteJWKSet, errors, jwtVerify } from 'jose';

const googleKeys = createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'));

export class InvalidGoogleCredential extends Error {}
export class GoogleProviderUnavailable extends Error {}

export async function verifyGoogleIdentityToken(idToken, clientId) {
  if (!clientId) throw new GoogleProviderUnavailable('Google Sign-In no está configurado.');
  if (idToken.length > 16_384) throw new InvalidGoogleCredential('La credencial de Google no es válida.');

  let payload;
  try {
    ({ payload } = await jwtVerify(idToken, googleKeys, {
      algorithms: ['RS256'],
      audience: clientId,
      issuer: ['https://accounts.google.com', 'accounts.google.com'],
      clockTolerance: 5,
    }));
  } catch (error) {
    if (error instanceof errors.JOSEError) {
      throw new InvalidGoogleCredential('No se pudo verificar la cuenta de Google.');
    }
    throw new GoogleProviderUnavailable('No se pudo conectar con Google para verificar la cuenta.', { cause: error });
  }

  if (typeof payload.email !== 'string' || payload.email_verified !== true || typeof payload.sub !== 'string') {
    throw new InvalidGoogleCredential('Google no confirmó el correo de esta cuenta.');
  }

  return { email: payload.email.trim().toLowerCase(), subject: payload.sub };
}
