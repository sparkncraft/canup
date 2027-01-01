import { createServer, type Server, type ServerResponse } from 'node:http';
import { URL } from 'node:url';
import { API_KEY_ENV, APP_KEYS_PAGE } from '../config/api-key-env.js';

/** The `error` the login page redirects with when the user cancels instead of approving. */
const ACCESS_DENIED_ERROR = 'access_denied';

export interface AuthorizationCallback {
  code: string;
}

export interface CallbackServerResult {
  /** The port the server is listening on (OS-assigned) */
  port: number;
  /** Resolves with the one-time code from the browser redirect. Throws on error. */
  callbackPromise: Promise<AuthorizationCallback>;
  /** Close the server */
  close: () => void;
}

/** A login that ended with a message that says it all, printed as it is. */
export class LoginStoppedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'LoginStoppedError';
  }
}

/** The user cancelled the login in the browser. */
export class LoginCancelledError extends LoginStoppedError {
  constructor() {
    super('Login cancelled.');
    this.name = 'LoginCancelledError';
  }
}

/** Signing in needs a person at a browser, which a CI run doesn't have. */
export class LoginNeedsBrowserError extends LoginStoppedError {
  constructor() {
    super(
      `Logging in needs a browser, and this is a CI run. Commands that use your app, such as deploy, work there with ${API_KEY_ENV} set to an API key from ${APP_KEYS_PAGE}.`,
    );
    this.name = 'LoginNeedsBrowserError';
  }
}

/** True for an error that says the system refused the operation, as an agent's sandbox does. */
export function isRefusedBySystem(err: unknown): boolean {
  const code = (err as NodeJS.ErrnoException | null)?.code;
  return code === 'EPERM' || code === 'EACCES';
}

/** A sandbox that lets the CLI neither listen for the browser's answer nor save the login. */
export class LoginRefusedBySystemError extends LoginStoppedError {
  constructor() {
    super(
      "Something on this computer, such as a coding agent's sandbox, doesn't let CanUp sign in. Allow this command to run outside the sandbox, or run it in your own terminal.",
    );
    this.name = 'LoginRefusedBySystemError';
  }
}

interface CallbackOk {
  ok: true;
  result: AuthorizationCallback;
}

interface CallbackErr {
  ok: false;
  error: Error;
}

type CallbackOutcome = CallbackOk | CallbackErr;

/** Long enough to sign up by email and verify the address before approving. */
export const LOGIN_TIMEOUT_MINUTES = 10;
const MS_PER_MINUTE = 60 * 1000;

/**
 * Start a local HTTP callback server for receiving the OAuth redirect.
 *
 * The server listens on 127.0.0.1 (never localhost, which can resolve to an
 * external interface) with port 0 (OS-assigned random port).
 *
 * Every /callback must carry `expectedState`; one without it is a reply to
 * some other login and gets a 400 page while the server keeps waiting. With
 * the expected state:
 * - GET /callback?code=<code>          -> resolves callbackPromise
 * - GET /callback?error=access_denied  -> rejects with LoginCancelledError
 * - GET /callback?error=<other>        -> rejects with the error
 * - GET /callback without code         -> 400 page, keeps waiting
 *
 * Automatically times out after `minutes`.
 */
export function startCallbackServer(
  expectedState: string,
  minutes = LOGIN_TIMEOUT_MINUTES,
): Promise<CallbackServerResult> {
  return new Promise((resolveStart, rejectStart) => {
    let resolveOutcome: (outcome: CallbackOutcome) => void;

    // Result-based promise that always resolves (never rejects directly) to
    // avoid unhandled rejection issues. The public callbackPromise wraps
    // this to throw on error outcomes.
    const outcomePromise = new Promise<CallbackOutcome>((resolve) => {
      resolveOutcome = resolve;
    });

    const callbackPromise = outcomePromise.then((outcome) => {
      if (outcome.ok) return outcome.result;
      throw outcome.error;
    });

    // Prevent Node/Vitest unhandled-rejection warnings. The consumer still
    // receives the rejection when they await callbackPromise.
    callbackPromise.catch(() => {});

    const server: Server = createServer((req, res) => {
      const url = new URL(req.url!, `http://127.0.0.1`);

      if (url.pathname === '/callback') {
        const code = url.searchParams.get('code');
        const error = url.searchParams.get('error');

        if (url.searchParams.get('state') !== expectedState) {
          sendPage(
            res,
            400,
            'error',
            'Something went wrong',
            'This reply is not for the login in progress. Run the command again.',
          );
          return;
        }

        if (error === ACCESS_DENIED_ERROR) {
          sendPage(
            res,
            200,
            'neutral',
            'Login cancelled',
            'Nothing changed. You can close this tab.',
          );
          resolveOutcome!({ ok: false, error: new LoginCancelledError() });
          return;
        }

        if (error) {
          sendPage(
            res,
            200,
            'error',
            'Login failed',
            escapeHtml(error),
            'You can close this tab and try again.',
          );
          resolveOutcome!({ ok: false, error: new Error(`OAuth error: ${error}`) });
          return;
        }

        if (code) {
          sendPage(
            res,
            200,
            'success',
            'You’re signed in',
            'Go back to your terminal or your coding agent to continue. You can close this tab.',
          );
          resolveOutcome!({ ok: true, result: { code } });
          return;
        }

        sendPage(
          res,
          400,
          'error',
          'Something went wrong',
          'The reply has no login code. Run the command again.',
        );
        return;
      }

      res.writeHead(404);
      res.end('Not found');
    });

    const timeout = setTimeout(() => {
      resolveOutcome!({
        ok: false,
        error: new Error(`Login timed out. No callback received within ${minutes} minutes.`),
      });
      server.close();
    }, minutes * MS_PER_MINUTE);

    void outcomePromise.then(() => {
      clearTimeout(timeout);
    });

    const close = () => {
      clearTimeout(timeout);
      server.close();
    };

    server.listen(0, '127.0.0.1', () => {
      const addr = server.address() as { port: number };
      resolveStart({
        port: addr.port,
        callbackPromise,
        close,
      });
    });

    server.on('error', (err) => {
      clearTimeout(timeout);
      rejectStart(isRefusedBySystem(err) ? new LoginRefusedBySystemError() : err);
    });
  });
}

/**
 * The look of every page the callback server serves: system fonts, the
 * browser's light or dark theme, nothing loaded from elsewhere.
 */
const PAGE_STYLE = `
:root { color-scheme: light dark; --bg: #f6f7f9; --card: #ffffff; --text: #16181d; --muted: #5c6370; --border: #e3e6eb; }
@media (prefers-color-scheme: dark) {
  :root { --bg: #121417; --card: #1c1f24; --text: #eceef2; --muted: #a1a8b3; --border: #2c3038; }
}
* { box-sizing: border-box; }
body { margin: 0; min-height: 100vh; display: grid; place-items: center; padding: 24px;
  background: var(--bg); color: var(--text);
  font: 16px/1.5 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }
main { width: 100%; max-width: 420px; padding: 32px; text-align: center;
  background: var(--card); border: 1px solid var(--border); border-radius: 12px; }
.brand { margin: 0 0 16px; font-size: 14px; font-weight: 600; letter-spacing: 0.02em; color: var(--muted); }
h1 { margin: 0 0 8px; font-size: 22px; line-height: 1.3; }
p { margin: 8px 0 0; color: var(--muted); }
.brand { display: inline-flex; align-items: center; gap: 8px; }
.mark { width: 20px; height: 20px; border-radius: 6px; background: #7c3aed; color: #fff;
  font-size: 12px; font-weight: 700; line-height: 20px; }
.icon { width: 48px; height: 48px; margin: 0 auto 16px; display: block; }
.success { color: #16a34a; } .error { color: #dc2626; } .neutral { color: var(--muted); }
`;

/** How the page's outcome reads at a glance. */
type PageTone = 'success' | 'error' | 'neutral';

/** One circled glyph per tone, drawn in the tone's color. */
const TONE_ICON_PATH: Record<PageTone, string> = {
  success: 'M8 12.5l2.5 2.5L16 9.5',
  error: 'M9 9l6 6M15 9l-6 6',
  neutral: 'M8 12h8',
};

function toneIcon(tone: PageTone): string {
  return `<svg class="icon ${tone}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="${TONE_ICON_PATH[tone]}"/></svg>`;
}

/** Serve a page; `paragraphs` are HTML, so escape any untrusted text first. */
function sendPage(
  res: ServerResponse,
  status: number,
  tone: PageTone,
  title: string,
  ...paragraphs: string[]
): void {
  res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(`<!DOCTYPE html>
<html lang="en"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} · CanUp</title>
<style>${PAGE_STYLE}</style>
</head><body><main>
<p class="brand"><span class="mark" aria-hidden="true">C</span>CanUp CLI</p>
${toneIcon(tone)}
<h1>${title}</h1>
${paragraphs.map((paragraph) => `<p>${paragraph}</p>`).join('\n')}
</main></body></html>`);
}

/** Escape HTML special characters to prevent XSS in error messages */
function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}
