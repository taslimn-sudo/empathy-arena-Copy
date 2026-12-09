import * as store from './store.js';
import { sign, verify, checkPasscode, throttle } from './auth.js';
import { evaluate, evalTurn, finishChatEv, generate, zeroEv, aiMode } from './ai.js';
import { derive, alloc, shuf, mkB, mkC, MODES, TYPE, PRIN, KB, COMP } from './kb.js';
import { publicQ, publicA, statsRows, recFor, normKey } from './game.js';
import seed from '../data/seed.json';

const R = (json, status = 200) => ({ json, status });
const bad = (msg, status = 400) => R({ error: msg }, status);
const pinOk = (p) => /^\d{6}$/.test(String(p || ''));
const clean = (s, n) => String(s ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').slice(0, n);
const aid = (pid, qid) => pid + '|' + qid;

async function loadBank() {
  let b = await store.get('kb', 'bank');
  if (!b) { b = { bases: seed.bases.map(mkB), chats: seed.chats.map(mkC) }; await store.put('kb', 'bank', b); }
  return b;
}
async function fullState(pin) {
  const s = await store.get('sessions', pin);
  if (!s) return null;
  const [pl, an] = await Promise.all([store.list('players', pin), store.list('answers', pin)]);
  const by = {};
  an.forEach((a) => ((by[a.pid] = by[a.pid] || {})[a.qid] = a));
  return { s, players: pl.map((p) => ({ ...p, answers: by[p.id] || {} })) };
}
async function finalize(pin) {
  const st = await fullState(pin);
  if (!st) return;
  const pm = Object.fromEntries(st.s.pool.map((q) => [q.id, q]));
  for (const p of st.players) {
    const r = recFor(p, pm, st.s);
    if (!r.n) continue;
    const pr = (await store.get('profiles', p.key)) || { name: p.name, key: p.key, s: [], h: { q: {}, b: {} }, lb: [] };
    pr.name = p.name;
    pr.s = (pr.s || []).filter((x) => x.pin !== pin).concat(r).slice(-30);
    await store.put('profiles', p.key, pr);
  }
}
// Score every unscored answer for a session (used by the trainer and when a session ends).
async function scorePending(pin, budgetMs = 45000) {
  const t0 = Date.now(), st = await fullState(pin);
  if (!st) return 0;
  const pm = Object.fromEntries(st.s.pool.map((q) => [q.id, q]));
  const todo = [];
  st.players.forEach((p) => Object.entries(p.answers).forEach(([qid, a]) => { const q = pm[qid]; if (q && !a.ev && (q.type !== 'chat' || (a.turns && a.turns.length))) todo.push({ q, a }); }));
  for (let i = 0; i < todo.length && Date.now() - t0 < budgetMs; i += 4) {
    await Promise.all(todo.slice(i, i + 4).map(async ({ q, a }) => {
      try {
        if (q.type === 'chat') { a.fin = 1; a.ev = await finishChatEv(q, a); } else a.ev = await evaluate(q, a.text);
        await store.put('answers', aid(a.pid, a.qid), a, pin);
      } catch (e) { /* stays unscored; trainer can retry */ }
    }));
  }
  const left = (await store.list('answers', pin)).filter((a) => !a.ev).length;
  return left;
}

export const routes = {
  'GET health': async () => R({ ok: true, ai: aiMode(), db: store.usingSupabase() ? 'supabase' : 'memory (test only)', authSecret: !!process.env.AUTH_SECRET, passcode: !!process.env.TRAINER_PASSCODE }),

  'POST trainer/login': async ({ body, ip }) => {
    if (!throttle('login:' + ip, 8, 60000)) return bad('Too many attempts. Wait a minute.', 429);
    if (!checkPasscode(body.passcode)) return bad('Wrong passcode', 401);
    return R({ token: sign({ role: 'trainer' }, 12 * 3600e3) });
  },

  'GET trainer/kb': async ({ auth }) => {
    if (!auth || auth.role !== 'trainer') return bad('Trainer only', 401);
    const b = await loadBank(), all = derive(b.bases, b.chats, Object.keys(TYPE)), counts = {};
    all.forEach((q) => (counts[q.type] = (counts[q.type] || 0) + 1));
    return R({ ...b, kb: KB, prin: PRIN, counts, total: all.length });
  },
  'POST trainer/kb': async ({ auth, body }) => {
    if (!auth || auth.role !== 'trainer') return bad('Trainer only', 401);
    if (!Array.isArray(body.bases) || !Array.isArray(body.chats) || body.bases.length > 400 || body.chats.length > 100) return bad('Invalid bank');
    await store.put('kb', 'bank', { bases: body.bases, chats: body.chats });
    return R({ ok: true });
  },
  'POST trainer/kbreset': async ({ auth }) => {
    if (!auth || auth.role !== 'trainer') return bad('Trainer only', 401);
    await store.put('kb', 'bank', { bases: seed.bases.map(mkB), chats: seed.chats.map(mkC) });
    return R({ ok: true });
  },
  'POST trainer/generate': async ({ auth, body, ip }) => {
    if (!auth || auth.role !== 'trainer') return bad('Trainer only', 401);
    if (!throttle('gen:' + ip, 10, 60000)) return bad('Slow down', 429);
    const src = clean(body.src, 20000), n = Math.max(1, Math.min(10, +body.n || 5));
    if (src.length < 20) return bad('Add training material first');
    const b = await loadBank(), existing = [...b.bases.map((x) => x.msg), ...b.chats.map((c) => c.topic)].slice(-30).join(' | ');
    const out = await generate(src, n, COMP[body.comp] ? body.comp : '', !!body.chat, existing);
    (body.chat ? b.chats : b.bases).unshift(...out);
    await store.put('kb', 'bank', b);
    return R({ added: out.length, bases: b.bases, chats: b.chats });
  },
  'POST trainer/evaltest': async ({ auth, body, ip }) => {
    if (!auth || auth.role !== 'trainer') return bad('Trainer only', 401);
    if (!throttle('test:' + ip, 20, 60000)) return bad('Slow down', 429);
    const q = { type: 'write', task: 'Write your reply to the customer.', msg: 'I booked my sample collection for 7 AM. It is already 8 AM, and nobody has arrived. I have been fasting since last night. This is extremely frustrating!', ctx: '', why: 'Our delay, and the customer is fasting.', need: 'Both', apology: true, ideal: 'I’m sorry you’ve been waiting. I understand how difficult it must be, especially after fasting. Let me check this immediately and help you with an update.' };
    return R({ ev: await evaluate(q, clean(body.text, 1200)) });
  },

  'POST session/create': async ({ auth, body }) => {
    if (!auth || auth.role !== 'trainer') return bad('Trainer only', 401);
    const md = MODES[body.mode] ? body.mode : 'quick', b = await loadBank();
    let pool = derive(b.bases, b.chats, MODES[md].ty);
    if (!pool.length) return bad('Approve some questions first');
    if (pool.length > 110) pool = shuf(pool).slice(0, 110);
    const n = Math.max(1, Math.min(+body.n || MODES[md].q, 15, pool.length));
    let pin; do pin = String(Math.floor(100000 + Math.random() * 900000)); while (await store.get('sessions', pin));
    const s = { pin, mode: md, n, diff: ['easy', 'mixed', 'hard'].includes(body.diff) ? body.diff : 'mixed', secs: Math.max(15, Math.min(+body.secs || MODES[md].secs, 900)), rm: body.rm === 'trainer' ? 'trainer' : 'instant', pool, idx: -1, phase: 'lobby', endsAt: 0, created: Date.now() };
    await store.put('sessions', pin, s, pin);
    return R({ pin });
  },
  'POST session/control': async ({ auth, body }) => {
    if (!auth || auth.role !== 'trainer' || !pinOk(body.pin)) return bad('Trainer only', 401);
    const s = await store.get('sessions', body.pin);
    if (!s) return bad('No such session', 404);
    const a = body.action;
    if (a === 'next') {
      const i = s.idx + 1;
      if (s.phase === 'done') return bad('Session already ended');
      if (i >= s.n) { s.phase = 'done'; } else { s.idx = i; s.phase = 'question'; s.endsAt = Date.now() + s.secs * 1000; }
    } else if (a === 'reveal') { if (s.phase === 'question') s.phase = 'reveal'; }
    else if (a === 'end') s.phase = 'done';
    else return bad('Unknown action');
    await store.put('sessions', s.pin, s, s.pin);
    if (s.phase === 'done') { await scorePending(s.pin, 40000); await finalize(s.pin); }
    return R({ ok: true, phase: s.phase });
  },
  'GET trainer/state': async ({ auth, query }) => {
    if (!auth || auth.role !== 'trainer' || !pinOk(query.pin)) return bad('Trainer only', 401);
    const st = await fullState(query.pin);
    if (!st) return bad('No such session', 404);
    const sess = query.pool === '1' ? st.s : { ...st.s, pool: undefined };
    return st ? R({ serverNow: Date.now(), session: sess, players: st.players }) : bad('No such session', 404);
  },
  'GET trainer/sessions': async ({ auth }) => {
    if (!auth || auth.role !== 'trainer') return bad('Trainer only', 401);
    const [ss, pl] = await Promise.all([store.list('sessions'), store.list('players')]);
    return R({ sessions: ss.map((s) => ({ pin: s.pin, mode: s.mode, n: s.n, phase: s.phase, created: s.created, players: pl.filter((p) => p.pin === s.pin).length })).sort((a, b) => b.created - a.created).slice(0, 30) });
  },
  'POST trainer/rescore': async ({ auth, body }) => {
    if (!auth || auth.role !== 'trainer' || !pinOk(body.pin)) return bad('Trainer only', 401);
    const left = await scorePending(body.pin, 45000), s = await store.get('sessions', body.pin);
    if (s && s.phase === 'done') await finalize(body.pin);
    return R({ left });
  },
  'GET trainer/progress': async ({ auth }) => {
    if (!auth || auth.role !== 'trainer') return bad('Trainer only', 401);
    return R({ profiles: (await store.list('profiles')).map((p) => ({ id: p.key, name: p.name, s: p.s })) });
  },

  'POST join': async ({ body, ip }) => {
    if (!throttle('join:' + ip, 30, 60000)) return bad('Too many attempts', 429);
    const pin = clean(body.pin, 6), name = clean(body.name, 40).trim();
    if (!pinOk(pin) || !name) return bad('Enter the 6-digit PIN and your name');
    const s = await store.get('sessions', pin);
    if (!s) return bad('No session with that PIN', 404);
    const key = normKey(name), pid = pin + ':' + key;
    let p = await store.get('players', pid);
    if (!p) {
      if (s.phase === 'done') return bad('This session has ended');
      const pr = (await store.get('profiles', key)) || { name, key, s: [], h: { q: {}, b: {} }, lb: [] };
      const pm = Object.fromEntries(s.pool.map((q) => [q.id, q]));
      const others = (await store.list('players', pin)).map((x) => x.qids);
      let qids = alloc(s, pr, others);
      p = { id: pid, pin, key, name, qids, t: Date.now() };
      await store.put('players', pid, p, pin);
      // Race guard: two agents joining in the same instant could receive the same set. Re-check once.
      const dup = (await store.list('players', pin)).filter((x) => x.id !== pid && [...x.qids].sort().join() === [...qids].sort().join() && x.t <= p.t);
      if (dup.length) { p.qids = alloc(s, pr, (await store.list('players', pin)).filter((x) => x.id !== pid).map((x) => x.qids)); await store.put('players', pid, p, pin); qids = p.qids; }
      pr.name = name; pr.h = pr.h || { q: {}, b: {} };
      qids.forEach((id) => { pr.h.q[id] = Date.now(); if (pm[id]) pr.h.b[pm[id].base] = Date.now(); });
      pr.lb = [...new Set(qids.map((id) => pm[id] && pm[id].base))];
      await store.put('profiles', key, pr);
    }
    return R({ token: sign({ role: 'agent', pid, pin, key }, 24 * 3600e3), name: p.name, pid });
  },
  'GET play/state': async ({ auth }) => {
    if (!auth || auth.role !== 'agent') return bad('Join first', 401);
    const [s, p] = await Promise.all([store.get('sessions', auth.pin), store.get('players', auth.pid)]);
    if (!s || !p) return bad('Session not found', 404);
    const [an, pl, pr] = await Promise.all([store.list('answers', auth.pin), store.list('players', auth.pin), store.get('profiles', auth.key)]);
    const mine = {}, by = {};
    an.forEach((a) => { (by[a.pid] = by[a.pid] || {})[a.qid] = a; if (a.pid === auth.pid) mine[a.qid] = a; });
    const done = s.phase === 'done', revealNow = s.phase === 'reveal' || done, allowEv = s.rm === 'instant' || revealNow, pm = Object.fromEntries(s.pool.map((q) => [q.id, q]));
    const qs = {}, answers = {};
    p.qids.forEach((id, i) => {
      if (i > s.idx && !done) return;
      const q = pm[id], a = mine[id], cur = i === s.idx, rv = done || (cur && s.phase === 'reveal');
      qs[id] = publicQ(q, auth.pid, rv, a && a.turns ? a.turns.length : 0);
      if (a) answers[id] = publicA(a, allowEv);
    });
    const board = revealNow ? statsRows(pl.map((x) => ({ ...x, answers: by[x.id] || {} }))) : null;
    return R({ serverNow: Date.now(), session: { pin: s.pin, mode: s.mode, n: s.n, secs: s.secs, rm: s.rm, idx: s.idx, phase: s.phase, endsAt: s.endsAt }, joined: pl.length, me: { id: auth.pid, name: p.name, qids: p.qids }, qs, answers, board, profile: pr ? { s: pr.s } : null });
  },
  'POST play/submit': async ({ auth, body }) => {
    if (!auth || auth.role !== 'agent') return bad('Join first', 401);
    const [s, p] = await Promise.all([store.get('sessions', auth.pin), store.get('players', auth.pid)]);
    if (!s || !p) return bad('Session not found', 404);
    const q = s.pool.find((x) => x.id === body.qid);
    if (!q || q.type === 'chat' || p.qids[s.idx] !== q.id) return bad('Not the current question');
    if (s.phase !== 'question' || Date.now() > s.endsAt + 4000) return bad('Time is up for this question');
    const ex = await store.get('answers', aid(auth.pid, q.id));
    if (ex) return R({ ok: true });
    const text = clean(body.text, 1200).trim(), a = { pid: auth.pid, qid: q.id, t: Date.now(), text };
    if (!text) a.ev = zeroEv(q);
    await store.put('answers', aid(auth.pid, q.id), a, auth.pin);
    return R({ ok: true });
  },
  'POST play/turn': async ({ auth, body }) => {
    if (!auth || auth.role !== 'agent') return bad('Join first', 401);
    const [s, p] = await Promise.all([store.get('sessions', auth.pin), store.get('players', auth.pid)]);
    if (!s || !p) return bad('Session not found', 404);
    const q = s.pool.find((x) => x.id === body.qid);
    if (!q || q.type !== 'chat' || p.qids[s.idx] !== q.id) return bad('Not the current chat');
    if (s.phase !== 'question' || Date.now() > s.endsAt + 4000) return bad('Time is up');
    const id = aid(auth.pid, q.id), a = (await store.get('answers', id)) || { pid: auth.pid, qid: q.id, t: Date.now(), text: '(live chat)', turns: [] };
    if (a.fin || a.turns.length >= q.turns.length) return bad('Conversation already complete');
    const text = clean(body.text, 1200).trim();
    if (!text) return bad('Type a reply first');
    a.turns.push({ text });
    await store.put('answers', id, a, auth.pin);
    return R({ ok: true, count: a.turns.length });
  },
  'POST play/score': async ({ auth, body, ip }) => {
    if (!auth || auth.role !== 'agent') return bad('Join first', 401);
    if (!throttle('score:' + auth.pid, 40, 60000)) return bad('Slow down', 429);
    const s = await store.get('sessions', auth.pin);
    if (!s) return bad('Session not found', 404);
    const q = s.pool.find((x) => x.id === body.qid), id = aid(auth.pid, body.qid), a = await store.get('answers', id);
    if (!q || !a) return bad('Nothing to score', 404);
    if (q.type === 'chat') {
      const i = +body.turn;
      if (Number.isInteger(i) && a.turns[i] && !a.turns[i].ev) {
        const ev = await evalTurn(q, a, i);
        const cur = (await store.get('answers', id)) || a; cur.turns[i].ev = cur.turns[i].ev || ev; await store.put('answers', id, cur, auth.pin);
      }
    } else if (!a.ev) { const ev = await evaluate(q, a.text); const cur = (await store.get('answers', id)) || a; cur.ev = cur.ev || ev; await store.put('answers', id, cur, auth.pin); }
    return R({ ok: true });
  },
  'POST play/finish': async ({ auth, body, ip }) => {
    if (!auth || auth.role !== 'agent') return bad('Join first', 401);
    if (!throttle('fin:' + auth.pid, 20, 60000)) return bad('Slow down', 429);
    const s = await store.get('sessions', auth.pin);
    if (!s) return bad('Session not found', 404);
    const q = s.pool.find((x) => x.id === body.qid), id = aid(auth.pid, body.qid);
    if (!q || q.type !== 'chat') return bad('Not a chat question');
    const a = (await store.get('answers', id)) || { pid: auth.pid, qid: q.id, t: Date.now(), text: '(live chat)', turns: [] };
    if (a.ev && a.fin) return R({ ok: true });
    const over = s.phase !== 'question' || Date.now() > s.endsAt - 500;
    if (a.turns.length < q.turns.length && !over) return bad('Reply to every message first');
    a.fin = 1; a.ev = await finishChatEv(q, a);
    await store.put('answers', id, a, auth.pin);
    return R({ ok: true });
  }
};
export async function handle(method, path, { token, query, body, ip }) {
  const key = method + ' ' + path, fn = routes[key];
  if (!fn) return bad('Not found', 404);
  try { return await fn({ auth: verify(token), query, body: body || {}, ip }); }
  catch (e) { console.error(key, e); return bad(e.message && /AUTH_SECRET|TRAINER_PASSCODE|ANTHROPIC_API_KEY/.test(e.message) ? e.message : 'Server error: ' + (e.message || 'unknown'), 500); }
}
