export interface VerifiedGoogleIdentity {
  email: string;
  subject: string;
}

export declare class InvalidGoogleCredential extends Error {}
export declare class GoogleProviderUnavailable extends Error {}
export declare function verifyGoogleIdentityToken(idToken: string, clientId: string): Promise<VerifiedGoogleIdentity>;
