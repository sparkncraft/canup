import { createServer, type Server, type ServerResponse } from 'node:http';
import { URL } from 'node:url';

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

/** The user cancelled the login in the browser. */
export class LoginCancelledError extends Error {
  constructor() {
    super('Login cancelled.');
    this.name = 'LoginCancelledError';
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
const LOGIN_TIMEOUT_MS = 10 * 60 * 1000;
export const LOGIN_TIMEOUT_MINUTES = LOGIN_TIMEOUT_MS / (60 * 1000);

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
 * Automatically times out after LOGIN_TIMEOUT_MINUTES.
 */
export function startCallbackServer(expectedState: string): Promise<CallbackServerResult> {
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
          sendPage(res, 400, 'Bad Request', 'This reply is not for the login in progress.');
          return;
        }

        if (error === ACCESS_DENIED_ERROR) {
          sendPage(res, 200, 'Login Cancelled', 'You can close this tab.');
          resolveOutcome!({ ok: false, error: new LoginCancelledError() });
          return;
        }

        if (error) {
          sendPage(
            res,
            200,
            'Login Failed',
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
            'Return to your terminal',
            'The CLI is finishing your login. You can close this tab.',
          );
          resolveOutcome!({ ok: true, result: { code } });
          return;
        }

        sendPage(res, 400, 'Bad Request', 'Missing code in the callback URL.');
        return;
      }

      res.writeHead(404);
      res.end('Not found');
    });

    const timeout = setTimeout(() => {
      resolveOutcome!({
        ok: false,
        error: new Error(
          `Login timed out. No callback received within ${LOGIN_TIMEOUT_MINUTES} minutes.`,
        ),
      });
      server.close();
    }, LOGIN_TIMEOUT_MS);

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
      rejectStart(err);
    });
  });
}

/** Serve a minimal page; `paragraphs` are HTML, so escape any untrusted text first. */
function sendPage(
  res: ServerResponse,
  status: number,
  title: string,
  ...paragraphs: string[]
): void {
  res.writeHead(status, { 'Content-Type': 'text/html' });
  res.end(`<!DOCTYPE html>
<html><head><title>${title}</title></head>
<body style="font-family: sans-serif; text-align: center; padding: 60px;">
<h1>${title}</h1>
${paragraphs.map((paragraph) => `<p>${paragraph}</p>`).join('\n')}
</body></html>`);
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
