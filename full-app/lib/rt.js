// Database + AI bridge so the Empathy Arena page runs unchanged on Vercel.
// Collections: bank->kb, sessions, players, profiles (all private, server-only via service role).
import crypto from 'crypto';
import { sign, verify, checkPasscode, throttle } from './auth.js';
import { get, put, listRows } from './store.js';
import { askJson } from './ai.js';

const DOMAIN = () => (process.env.ALLOWED_EMAIL_DOMAIN || '').trim().toLowerCase().replace(/^@/, '');
const CLIENT = () => (process.env.GOOGLE_CLIENT_ID || '').trim();
const gateOn = () => !!(DOMAIN() && CLIENT());
// Verify a Google ID token with Google, then require our client id, a verified email and the company domain.
async function googleUser(idToken) {
  const r = await fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(idToken));
  if (!r.ok) throw new Error('Google sign-in could not be verified');
  const g = await r.json();
  const email = String(g.email || '').toLowerCase();
  if (g.aud !== CLIENT()) throw new Error('Sign-in was for a different app');
  if (String(g.email_verified) !== 'true') throw new Error('Email is not verified');
  if (!email.endsWith('@' + DOMAIN()) || g.hd !== DOMAIN()) throw new Error('Please sign in with your @' + DOMAIN() + ' email');
  return { email, name: g.name || email.split('@')[0] };
}

const TABLE = { bank: 'kb', sessions: 'sessions', players: 'players', profiles: 'profiles' };
const ok = (json) => ({ status: 200, json });
const err = (status, m) => ({ status, json: { error: m } });
const clean = (o) => JSON.parse(JSON.stringify(o ?? {}));

function who(token) {
  const p = verify(token);
  return p && p.uid ? { uid: String(p.uid), owner: !!p.owner } : null;
}
function parsePath(path) {
  const [c, id, ...rest] = String(path || '').split('/');
  if (!TABLE[c] || !id || rest.length || id.length > 80 || /[^A-Za-z0-9_.-]/.test(id)) return null;
  return { c, id };
}
const canRead = (u, c, id) => (c === 'sessions' ? true : c === 'bank' ? u.owner : u.owner || id === u.uid);
const canWrite = (u, c, id) => (c === 'bank' || c === 'sessions' ? u.owner : u.owner || id === u.uid);

export async function rt(body, token, ip) {
  const op = body && body.op;
  if (op === 'login') {
    if (!throttle('login:' + ip, 8, 60000)) return err(429, 'Too many attempts. Wait a minute.');
    let good = false;
    try { good = checkPasscode(body.passcode); } catch (e) { return err(500, e.message); }
    if (!good) return err(401, 'Wrong passcode');
    return ok({ token: sign({ uid: 'owner', owner: true }, 12 * 3600 * 1000), uid: 'owner', owner: true });
  }
  if (op === 'config') return ok({ gate: gateOn(), clientId: gateOn() ? CLIENT() : '', domain: DOMAIN() });
  if (op === 'google') {
    if (!gateOn()) return err(400, 'Google sign-in is not set up');
    if (!throttle('g:' + ip, 20, 60000)) return err(429, 'Too many attempts. Wait a minute.');
    try {
      const g = await googleUser(String(body.credential || ''));
      const uid = 'u' + crypto.createHash('sha256').update(g.email).digest('base64url').slice(0, 14);
      return ok({ uid, owner: false, name: g.name, email: g.email, token: sign({ uid, owner: false, email: g.email }, 30 * 24 * 3600 * 1000) });
    } catch (e) { return err(401, e.message); }
  }
  if (op === 'whoami') {
    const u = who(token);
    if (u) return ok({ uid: u.uid, owner: u.owner, token });
    if (gateOn()) return err(401, 'Sign in with Google');
    if (!throttle('mint:' + ip, 60, 60000)) return err(429, 'Too many requests');
    const uid = 'a' + crypto.randomBytes(9).toString('base64url').replace(/[^A-Za-z0-9]/g, 'x');
    return ok({ uid, owner: false, token: sign({ uid, owner: false }, 120 * 24 * 3600 * 1000) });
  }
  const u = who(token);
  if (!u) return err(401, 'Please reload the page');
  if (op === 'sample') {
    if (!throttle('ai:' + u.uid, 40, 60000)) return err(429, 'Slow down a little and try again');
    const prompt = String(body.prompt || '');
    if (!prompt || prompt.length > 30000) return err(400, 'Bad prompt');
    try { return ok({ result: await askJson(prompt) }); } catch (e) { return err(502, e.message || 'AI error'); }
  }
  if (op === 'get' || op === 'set' || op === 'update') {
    const p = parsePath(body.path);
    if (!p) return err(400, 'Bad path');
    if (op === 'get') {
      if (!canRead(u, p.c, p.id)) return err(403, 'Not allowed');
      const d = await get(TABLE[p.c], p.id);
      return ok({ exists: d !== null, data: d });
    }
    if (!canWrite(u, p.c, p.id)) return err(403, 'Not allowed');
    if (JSON.stringify(body.data || {}).length > 900000) return err(413, 'Too large');
    const data = op === 'update' ? Object.assign((await get(TABLE[p.c], p.id)) || {}, clean(body.data)) : clean(body.data);
    await put(TABLE[p.c], p.id, data, data.pin != null ? String(data.pin) : null);
    return ok({ ok: true });
  }
  if (op === 'list') {
    const c = body.col;
    if (!TABLE[c]) return err(400, 'Bad collection');
    const w = body.where; // ["pin","==",value]
    if (c === 'players' && w && w[0] === 'pin') {
      const rows = await listRows('players', String(w[2]));
      return ok({ docs: rows.map((r) => ({ id: r.id, data: u.owner ? r.data : { pin: r.data.pin, qids: r.data.qids || [] } })) });
    }
    if (!u.owner) return err(403, 'Not allowed');
    return ok({ docs: await listRows(TABLE[c]) });
  }
  return err(400, 'Unknown request');
}
