export interface VerifiedFirebaseIdentity {
  email: string;
  subject: string;
}

export declare class InvalidFirebaseCredential extends Error {}
export declare class FirebaseProviderUnavailable extends Error {}
export declare function verifyFirebaseIdentityToken(idToken: string, projectId: string): Promise<VerifiedFirebaseIdentity>;
