/**
 * Google Sheets API (read-only) — OAuth2 access token via a service-account
 * JWT assertion, same mechanism this repo already uses for FCM push (see
 * `_shared/fcm.ts` — that file does the identical dance for the
 * `firebase.messaging` scope). Reusing the proven pattern rather than
 * inventing a new one: PKCS#8 private key -> crypto.subtle RS256 sign ->
 * POST to Google's token endpoint -> short-lived Bearer token.
 *
 * WHY a service account instead of a bare API key (the other common way to
 * read a public Google Sheet): an API key only works if the spreadsheet is
 * shared "Anyone with the link can view". The source sheet here
 * ("VFPL Collections Engine") holds live customer-level receivables data —
 * sharing it that widely just to make the sync simple is the wrong
 * trade-off. A service account reads it with the sheet shared to exactly
 * one non-human identity (Viewer), nothing more exposed than today.
 *
 * SETUP (manual, one-time, by Yash — no tool here can do either step):
 *   1. Google Cloud Console → create a service account, enable the Google
 *      Sheets API on that project, generate a JSON key.
 *   2. Open the "VFPL Collections Engine" spreadsheet → Share → add the
 *      service account's `client_email` as Viewer.
 *   3. Supabase dashboard → Edge Functions → Secrets → add
 *      GOOGLE_SHEETS_SERVICE_ACCOUNT_JSON, pasting the whole key JSON.
 * Until that secret is set, collections-sync returns a clear JSON error
 * (caught, not thrown uncaught) rather than silently doing nothing.
 */

interface ServiceAccount {
  client_email: string;
  private_key: string;
  token_uri?: string;
}

const SCOPE = 'https://www.googleapis.com/auth/spreadsheets.readonly';

/** Cached across calls within one function instance — the token lasts an hour. */
let cachedToken: { value: string; expiresAt: number } | null = null;

function loadServiceAccount(): ServiceAccount {
  const raw = Deno.env.get('GOOGLE_SHEETS_SERVICE_ACCOUNT_JSON');
  if (!raw) {
    throw new Error('Missing GOOGLE_SHEETS_SERVICE_ACCOUNT_JSON edge function secret.');
  }
  let parsed: ServiceAccount;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error('GOOGLE_SHEETS_SERVICE_ACCOUNT_JSON is not valid JSON.');
  }
  if (!parsed.client_email || !parsed.private_key) {
    throw new Error('GOOGLE_SHEETS_SERVICE_ACCOUNT_JSON is missing client_email or private_key.');
  }
  return parsed;
}

const b64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/** PEM (PKCS#8) → raw DER bytes for crypto.subtle.importKey. */
function pemToBytes(pem: string): Uint8Array {
  const body = pem
    .replace(/-----BEGIN PRIVATE KEY-----/, '')
    .replace(/-----END PRIVATE KEY-----/, '')
    // Secrets managers often store the key with literal \n rather than newlines.
    .replace(/\\n/g, '')
    .replace(/\s/g, '');
  const binary = atob(body);
  return Uint8Array.from(binary, (c) => c.charCodeAt(0));
}

/**
 * Google OAuth2 access token, via a service-account JWT assertion.
 *
 * NOTE on `Date.now()` below: this is an absolute unix instant used only for
 * an OAuth token's iat/exp window (max lifetime one hour), not a calendar
 * "today"/month/date-boundary computation — the IST-date rule in CLAUDE.md
 * (never plain `new Date()` for date-boundary logic) does not apply here.
 */
export async function getGoogleSheetsAccessToken(): Promise<string> {
  const sa = loadServiceAccount();
  const now = Math.floor(Date.now() / 1000);
  if (cachedToken && cachedToken.expiresAt > now + 60) return cachedToken.value;

  const header = { alg: 'RS256', typ: 'JWT' };
  const claims = {
    iss: sa.client_email,
    scope: SCOPE,
    aud: sa.token_uri ?? 'https://oauth2.googleapis.com/token',
    exp: now + 3600,
    iat: now,
  };

  const enc = new TextEncoder();
  const unsigned =
    `${b64url(enc.encode(JSON.stringify(header)))}.${b64url(enc.encode(JSON.stringify(claims)))}`;

  const key = await crypto.subtle.importKey(
    'pkcs8',
    pemToBytes(sa.private_key),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const signature = new Uint8Array(
    await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, enc.encode(unsigned))
  );
  const assertion = `${unsigned}.${b64url(signature)}`;

  const res = await fetch(claims.aud, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
  });

  if (!res.ok) {
    throw new Error(`Google token exchange failed (${res.status}): ${await res.text()}`);
  }

  const json = await res.json() as { access_token: string; expires_in: number };
  cachedToken = { value: json.access_token, expiresAt: now + (json.expires_in ?? 3600) };
  return json.access_token;
}
