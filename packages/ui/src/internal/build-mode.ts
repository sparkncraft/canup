// Only the one variable this module reads, rather than Node's types for a
// package that runs in the browser.
declare const process: { env: { NODE_ENV?: string } };

/** Which build of the Canva app is running: `canva apps start` or `canva apps build`. */
export type CanvaBuildMode = 'development' | 'production';

/** Request header that tells CanUp which build of the app sent the request. */
export const BUILD_MODE_HEADER = 'X-CanUp-Build';

/**
 * The build mode the app was bundled in, or `null` when it can't be told.
 *
 * `process.env.NODE_ENV` stays as written in this package's published code, so
 * the app's own bundler replaces it when the app is built (webpack does this for
 * every Canva app: `development` under `canva apps start`, `production` under
 * `canva apps build`). A bundler that doesn't replace it leaves a `process`
 * that doesn't exist in the browser; the read throws and the mode is unknown.
 * The read isn't guarded with `typeof process`, because bundlers replace only
 * the full `process.env.NODE_ENV` expression and leave `process` itself
 * undefined, so the guard would hide the replaced value.
 */
export function canvaBuildMode(): CanvaBuildMode | null {
  let nodeEnv: string | undefined;
  try {
    nodeEnv = process.env.NODE_ENV;
  } catch {
    return null;
  }
  return nodeEnv === 'production' || nodeEnv === 'development' ? nodeEnv : null;
}
