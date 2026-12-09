import { describe, expect, test } from 'vitest';
import { challengeFor, createPkcePair } from './pkce.js';

/** RFC 7636 Appendix B: the example verifier and its S256 challenge. */
const RFC_7636_VERIFIER = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk';
const RFC_7636_CHALLENGE = 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM';

/** 32 random bytes, base64url-encoded without padding. */
const VERIFIER_LENGTH = 43;
const BASE64URL_PATTERN = /^[A-Za-z0-9_-]+$/;

describe('PKCE', () => {
  test('derives the S256 challenge of the RFC 7636 example verifier', () => {
    expect(challengeFor(RFC_7636_VERIFIER)).toBe(RFC_7636_CHALLENGE);
  });

  test('creates a 43-character base64url verifier with its matching challenge', () => {
    const { verifier, challenge } = createPkcePair();

    expect(verifier).toHaveLength(VERIFIER_LENGTH);
    expect(verifier).toMatch(BASE64URL_PATTERN);
    expect(challenge).toBe(challengeFor(verifier));
  });

  test('creates a fresh verifier on every call', () => {
    expect(createPkcePair().verifier).not.toBe(createPkcePair().verifier);
  });
});
