import { NextResponse } from 'next/server';
import { handle } from '../../../lib/handlers.js';
export const maxDuration = 60;
export const dynamic = 'force-dynamic';
async function run(req, ctx, method) {
  const path = (ctx.params.path || []).join('/'), url = new URL(req.url);
  let body = {};
  if (method === 'POST') { try { body = await req.json(); } catch { body = {}; } }
  const tok = (req.headers.get('authorization') || '').replace(/^Bearer /, '');
  const ip = (req.headers.get('x-forwarded-for') || 'local').split(',')[0].trim();
  const r = await handle(method, path, { token: tok, query: Object.fromEntries(url.searchParams), body, ip });
  return NextResponse.json(r.json, { status: r.status, headers: { 'Cache-Control': 'no-store' } });
}
export const GET = (req, ctx) => run(req, ctx, 'GET');
export const POST = (req, ctx) => run(req, ctx, 'POST');
