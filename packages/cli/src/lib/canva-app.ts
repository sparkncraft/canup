/**
 * What CanUp accepts for a Canva app, checked before anything is sent, so
 * `init` can say what to change, or ask again, before it registers the app.
 */

/** The longest Canva App ID CanUp can register. */
export const CANVA_APP_ID_MAX_LENGTH = 46;

/** The longest app name CanUp accepts. */
export const APP_NAME_MAX_LENGTH = 120;

const CANVA_APP_ID_PATTERN = new RegExp(`^[A-Za-z0-9_-]{1,${CANVA_APP_ID_MAX_LENGTH}}$`);

/** An app's pages in Canva's Developer Portal: `canva.com/developers/app/<id>/…`. */
const DEVELOPER_PORTAL_APP_URL = /canva\.com\/developers\/apps?\/([A-Za-z0-9_-]+)/;

/** Canva's API, which `CANVA_JWKS_URL` replaces in tests that stand in for it. */
const CANVA_API_URL = 'https://api.canva.com';

/** Where Canva publishes an app's keys; Canva answers 404 for an app it doesn't have. */
const appKeysUrl = (id: string) =>
  new URL(
    `/rest/v1/apps/${encodeURIComponent(id)}/jwks`,
    process.env.CANVA_JWKS_URL ?? CANVA_API_URL,
  ).href;

/** How long to wait for Canva before taking the ID as good. */
const CANVA_LOOKUP_TIMEOUT_MS = 3_000;

/**
 * The Canva App ID in what a developer gave: the ID itself, or the address of
 * the app's page in the Developer Portal. Anything else comes back trimmed.
 */
export function canvaAppIdFrom(given: string): string {
  return DEVELOPER_PORTAL_APP_URL.exec(given)?.[1] ?? given.trim();
}

/** What is wrong with a Canva App ID, in a sentence; null when CanUp accepts it. */
export function canvaAppIdProblem(id: string): string | null {
  if (!id)
    return "Enter your app's Canva App ID, or paste the address of its page in the Developer Portal.";
  if (CANVA_APP_ID_PATTERN.test(id)) return null;
  return `"${id}" is not a Canva App ID: it has 1 to ${CANVA_APP_ID_MAX_LENGTH} letters, digits, hyphens or underscores. Copy it from Canva's Developer Portal, under Your apps, or paste the address of the app's page.`;
}

/** What is wrong with an app name, in a sentence; null when CanUp accepts it. */
export function appNameProblem(name: string): string | null {
  const length = name.trim().length;
  if (length === 0) return 'Enter a name for the app.';
  if (length > APP_NAME_MAX_LENGTH) {
    return `An app name can have at most ${APP_NAME_MAX_LENGTH} characters; this one has ${length}.`;
  }
  return null;
}

/**
 * Whether Canva has no app with this ID, draft or released. Only Canva's own
 * 404 says so: when Canva is slow, down or answers anything else, the ID is
 * taken as good, and CanUp checks it again when the app is registered.
 */
export async function isUnknownToCanva(id: string): Promise<boolean> {
  try {
    const response = await fetch(appKeysUrl(id), {
      signal: AbortSignal.timeout(CANVA_LOOKUP_TIMEOUT_MS),
    });
    await response.body?.cancel();
    return response.status === 404;
  } catch {
    return false;
  }
}
