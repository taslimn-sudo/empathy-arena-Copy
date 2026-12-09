import { P, cname } from './kb.js';
export const normKey = (n) => String(n || '').toLowerCase().replace(/\s+/g, ' ').trim().slice(0, 40);
export function publicQ(q, pid, reveal, shown) {
  const b = { id: q.id, type: q.type, comp: q.comp, diff: q.diff, topic: q.topic, ctx: q.ctx || '', task: q.task, cn: cname(pid, q.id) };
  if (q.type === 'chat') { b.turns = q.turns.slice(0, shown + 1).map((t) => ({ c: t.c })); b.nTurns = q.turns.length; }
  else { b.msg = q.msg; b.agentReply = q.agentReply || ''; if (q.type === 'multi') b.turns = q.turns.map((t) => ({ c: t.c })); }
  if (reveal) { b.ideal = q.ideal; if (q.turns) b.turns = q.turns; }
  return b;
}
export function publicA(a, allowEv) {
  const o = { t: a.t, text: a.text, scored: !!a.ev };
  if (a.turns) o.turns = a.turns.map((t) => ({ text: t.text, scored: !!t.ev, ev: allowEv ? t.ev : undefined }));
  if (a.fin) o.fin = 1;
  if (a.ev && allowEv) o.ev = a.ev;
  return o;
}
export function statsRows(players) {
  return players.map((p) => {
    const evs = Object.values(p.answers || {}).map((a) => a.ev).filter(Boolean), n = evs.length, sm = (k) => evs.reduce((s, e) => s + e[k], 0);
    return { id: p.id, name: p.name, n, tot: sm('total'), avg: n ? sm('total') / n : 0, emp: n ? sm('emp') / n : 0, ok: evs.filter((e) => e.verdict === 'Correct').length, bad: evs.filter((e) => e.verdict !== 'Correct').length };
  }).sort((a, b) => b.tot - a.tot || b.avg - a.avg);
}
export function recFor(p, pm, s) {
  const A = Object.entries(p.answers || {}).map(([id, a]) => ({ q: pm[id], ev: a.ev })).filter((x) => x.q && x.ev), c = {}, ty = {}, pa = {}, tg = {};
  let ia = 0, iv = 0;
  A.forEach(({ q, ev }) => {
    (c[q.comp] = c[q.comp] || [0, 0]); c[q.comp][0] += ev.total; c[q.comp][1]++;
    (ty[q.type] = ty[q.type] || [0, 0]); ty[q.type][0] += ev.total; ty[q.type][1]++;
    P.forEach(([k, m]) => { pa[k] = pa[k] || [0, 0]; pa[k][0] += (ev[k] / m) * 100; pa[k][1]++; });
    ev.tags.forEach((t) => (tg[t] = (tg[t] || 0) + 1));
    if (ev.chat) { iv += ev.chat.avail; ia += ev.chat.ident; }
  });
  const tot = A.reduce((x, y) => x + y.ev.total, 0);
  return { pin: s.pin, d: Date.now(), mode: s.mode, tot, avg: A.length ? Math.round(tot / A.length) : 0, n: A.length, c, ty, pa, tg, oi: [ia, iv] };
}
