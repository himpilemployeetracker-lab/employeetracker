// Password hashing (PBKDF2-SHA256) and session helpers. Uses only Web Crypto, so it runs on Cloudflare Workers.

const ITERATIONS = 100000; // maximum supported by Workers' PBKDF2
const enc = new TextEncoder();

const toB64 = bytes => btoa(String.fromCharCode(...bytes));
const fromB64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));

export async function hashPassword(password, saltB64) {
  const salt = saltB64 ? fromB64(saltB64) : crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations: ITERATIONS, hash: 'SHA-256' },
    key,
    256
  );
  return { salt: toB64(salt), hash: toB64(new Uint8Array(bits)) };
}

function sameText(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function verifyPassword(password, saltB64, expectedHash) {
  const { hash } = await hashPassword(password, saltB64);
  return sameText(hash, expectedHash);
}

export function newToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return [...bytes].map(b => b.toString(16).padStart(2, '0')).join('');
}

// Returns {token, user} for a valid, unexpired session; otherwise null
export async function getSession(db, request) {
  const header = request.headers.get('authorization') || '';
  const match = header.match(/^Bearer\s+([a-f0-9]{64})$/);
  if (!match) return null;
  const token = match[1];
  const row = await db
    .prepare(`SELECT s.expires_at, u.id, u.name, u.email, u.role, u.rate
              FROM sessions s JOIN users u ON u.id = s.user_id
              WHERE s.token = ? AND u.active = 1`)
    .bind(token)
    .first();
  if (!row) return null;
  if (new Date(row.expires_at) < new Date()) {
    await db.prepare('DELETE FROM sessions WHERE token = ?').bind(token).run();
    return null;
  }
  return {
    token,
    user: { id: row.id, name: row.name, email: row.email, role: row.role, rate: row.rate },
  };
}

// Setup-link tokens are stored only as a SHA-256 hash, so a leaked database can't be used to sign in
export async function sha256Hex(text) {
  const digest = await crypto.subtle.digest('SHA-256', enc.encode(text));
  return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('');
}
