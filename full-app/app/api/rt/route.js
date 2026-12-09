import { NextResponse } from 'next/server';
import { rt } from '../../../lib/rt.js';
export const maxDuration = 60;
export const dynamic = 'force-dynamic';
export async function POST(req) {
  let body = {};
  try { body = await req.json(); } catch { body = {}; }
  const tok = (req.headers.get('authorization') || '').replace(/^Bearer /, '');
  const ip = (req.headers.get('x-forwarded-for') || 'local').split(',')[0].trim();
  try {
    const r = await rt(body, tok, ip);
    return NextResponse.json(r.json, { status: r.status, headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    return NextResponse.json({ error: e.message || 'Server error' }, { status: 500 });
  }
}
