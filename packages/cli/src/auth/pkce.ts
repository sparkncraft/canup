import { createHash, randomBytes } from 'node:crypto';

const PKCE_VERIFIER_BYTES = 32;

/** The PKCE challenge method the CLI sends; `challengeFor` derives the challenge. */
export const PKCE_CHALLENGE_METHOD = 'S256';

/**
 * A Proof Key for Code Exchange pair (RFC 7636). The challenge goes to the
 * browser; the verifier stays in the CLI until it redeems the login code.
 */
export interface PkcePair {
  verifier: string;
  challenge: string;
}

export function createPkcePair(): PkcePair {
  const verifier = randomBytes(PKCE_VERIFIER_BYTES).toString('base64url');
  return { verifier, challenge: challengeFor(verifier) };
}

/** The S256 challenge for a verifier: base64url(SHA-256(verifier)). */
export function challengeFor(verifier: string): string {
  return createHash('sha256').update(verifier).digest('base64url');
}
