import crypto from 'crypto';
const secret = () => {
  const s = process.env.AUTH_SECRET;
  if (!s || s.length < 16) throw new Error('AUTH_SECRET must be set (16+ characters)');
  return s;
};
const b64 = (b) => Buffer.from(b).toString('base64url');
export function sign(payload, ttlMs) {
  const body = b64(JSON.stringify({ ...payload, exp: Date.now() + ttlMs }));
  return body + '.' + crypto.createHmac('sha256', secret()).update(body).digest('base64url');
}
export function verify(token) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return null;
  const [body, sig] = token.split('.');
  const good = crypto.createHmac('sha256', secret()).update(body).digest('base64url');
  const a = Buffer.from(sig || ''), b = Buffer.from(good);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try { const p = JSON.parse(Buffer.from(body, 'base64url').toString()); return p.exp > Date.now() ? p : null; } catch { return null; }
}
export function checkPasscode(input) {
  const real = process.env.TRAINER_PASSCODE || '';
  if (real.length < 6) throw new Error('TRAINER_PASSCODE must be set (6+ characters)');
  const a = crypto.createHash('sha256').update(String(input || '')).digest();
  const b = crypto.createHash('sha256').update(real).digest();
  return crypto.timingSafeEqual(a, b);
}
// Tiny in-memory throttle (per server instance) to blunt abuse of the AI-calling endpoints.
const hits = new Map();
export function throttle(key, max, windowMs) {
  const now = Date.now(), arr = (hits.get(key) || []).filter((t) => now - t < windowMs);
  if (arr.length >= max) return false;
  arr.push(now); hits.set(key, arr); return true;
}
