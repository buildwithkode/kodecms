import { env } from '../config/env';

type OriginCallback = (err: Error | null, origin?: boolean | string) => void;

const LOCALHOST_ORIGIN = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

/**
 * CORS origin check shared by the HTTP API (main.ts) and the Socket.io gateway,
 * so both accept exactly the same origins.
 *
 * - No Origin header (curl, server-to-server, mobile apps) → allowed.
 * - Outside production, any localhost / 127.0.0.1 port → allowed.
 * - Otherwise only entries of the comma-separated CORS_ORIGIN.
 * - '*' sends a literal wildcard rather than echoing the origin, so browsers
 *   still refuse credentialed cross-site requests.
 * - Disallowed origins get no CORS headers (not an Error, which becomes a 500).
 */
export function corsOrigin(origin: string | undefined, callback: OriginCallback): void {
  const origins = env.CORS_ORIGIN.split(',').map((s) => s.trim()).filter(Boolean);
  if (!origin) return callback(null, true);
  if (env.NODE_ENV !== 'production' && LOCALHOST_ORIGIN.test(origin)) return callback(null, true);
  if (origins.includes(origin)) return callback(null, true);
  if (origins.includes('*')) return callback(null, '*');
  return callback(null, false);
}

const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'];

/** The admin's CORS rules: CORS_ORIGIN only, with cookies (the refresh cookie). */
const PRIVATE_CORS = {
  origin: corsOrigin,
  methods: METHODS,
  allowedHeaders: ['Content-Type', 'Authorization', 'X-API-Key'],
  credentials: true,
};

/** Plugin routes any website may call (PluginManifest.browserApi): every origin, no cookies, no login headers. */
const OPEN_CORS = {
  origin: '*',
  methods: METHODS,
  allowedHeaders: ['Content-Type'],
  credentials: false,
  maxAge: 600,
};

/**
 * CORS options per request, for app.enableCors(). `openPrefixes` returns the
 * first path segments under /api that are open to every website — the
 * `browserApi` of enabled plugins — and is read on every request, so turning a
 * plugin off closes them again.
 */
export function corsOptionsDelegate(openPrefixes: () => string[]) {
  return (req: { url?: string }, callback: (err: Error | null, options?: Record<string, unknown>) => void) => {
    const match = /^\/api\/([^/?#]+)/.exec(req.url ?? '');
    let open = false;
    if (match) {
      try {
        open = openPrefixes().includes(decodeURIComponent(match[1]).toLowerCase());
      } catch {
        open = false;
      }
    }
    callback(null, open ? OPEN_CORS : PRIVATE_CORS);
  };
}
