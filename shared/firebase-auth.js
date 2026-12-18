import { createRemoteJWKSet, errors, jwtVerify } from 'jose';

const firebaseKeys = createRemoteJWKSet(new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'));

export class InvalidFirebaseCredential extends Error {}
export class FirebaseProviderUnavailable extends Error {}

export async function verifyFirebaseIdentityToken(idToken, projectId) {
  if (!projectId) throw new FirebaseProviderUnavailable('Firebase Authentication no está configurado.');
  if (typeof idToken !== 'string' || idToken.length > 16_384) {
    throw new InvalidFirebaseCredential('La credencial de Firebase no es válida.');
  }

  let payload;
  try {
    ({ payload } = await jwtVerify(idToken, firebaseKeys, {
      algorithms: ['RS256'],
      audience: projectId,
      issuer: `https://securetoken.google.com/${projectId}`,
      clockTolerance: 5,
    }));
  } catch (error) {
    if (error instanceof errors.JOSEError) {
      throw new InvalidFirebaseCredential('No se pudo verificar la cuenta de Google.');
    }
    throw new FirebaseProviderUnavailable('No se pudo conectar con Firebase para verificar la cuenta.', { cause: error });
  }

  if (
    typeof payload.email !== 'string'
    || payload.email_verified !== true
    || typeof payload.sub !== 'string'
    || payload.sub.length === 0
    || payload.sub.length > 128
  ) {
    throw new InvalidFirebaseCredential('Firebase no confirmó el correo de esta cuenta.');
  }

  return { email: payload.email.trim().toLowerCase(), subject: payload.sub };
}
