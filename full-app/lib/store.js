// Storage layer. Supabase Postgres in production; in-memory only when MOCK_STORE=1 (tests).
import { createClient } from '@supabase/supabase-js';
const mem = {};
let sb = null;
export const usingSupabase = () => !!(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY) && process.env.MOCK_STORE !== '1';
function client() {
  if (!sb) sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
  return sb;
}
const T = (t) => (mem[t] = mem[t] || new Map());
export async function get(table, id) {
  if (!usingSupabase()) return T(table).get(id) ?? null;
  const { data, error } = await client().from(table).select('data').eq('id', id).maybeSingle();
  if (error) throw new Error(error.message);
  return data ? data.data : null;
}
export async function put(table, id, data, pin = null) {
  if (!usingSupabase()) { T(table).set(id, JSON.parse(JSON.stringify(data))); T(table + '#pin').set(id, pin); return; }
  const { error } = await client().from(table).upsert({ id, pin, data, updated_at: new Date().toISOString() });
  if (error) throw new Error(error.message);
}
export async function list(table, pin = null) {
  if (!usingSupabase()) {
    const out = [];
    for (const [id, v] of T(table)) if (pin === null || T(table + '#pin').get(id) === pin) out.push(v);
    return out;
  }
  let q = client().from(table).select('data');
  if (pin !== null) q = q.eq('pin', pin);
  const { data, error } = await q.limit(5000);
  if (error) throw new Error(error.message);
  return data.map((r) => r.data);
}
export async function del(table, id) {
  if (!usingSupabase()) { T(table).delete(id); return; }
  const { error } = await client().from(table).delete().eq('id', id);
  if (error) throw new Error(error.message);
}
// Like list(), but keeps each row's id: [{ id, data }].
export async function listRows(table, pin = null) {
  if (!usingSupabase()) {
    const out = [];
    for (const [id, v] of T(table)) if (pin === null || T(table + '#pin').get(id) === pin) out.push({ id, data: v });
    return out;
  }
  let q = client().from(table).select('id,data');
  if (pin !== null) q = q.eq('pin', pin);
  const { data, error } = await q.limit(5000);
  if (error) throw new Error(error.message);
  return data.map((r) => ({ id: r.id, data: r.data }));
}
