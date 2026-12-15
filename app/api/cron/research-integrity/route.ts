import { tryServiceKey } from "@/lib/try-online-config";
import { timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { verifyPendingContent } from '@/lib/research-data/verify-content';
export const runtime = 'nodejs';
export const maxDuration = 60;
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const given = Buffer.from(request.headers.get('authorization') || ''), expected = Buffer.from(`Bearer ${secret}`);
  if (!secret || given.length !== expected.length || !timingSafeEqual(given, expected)) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  // Verification only reads stored bytes and writes verification columns, so it also runs while the web
  // collection flag is off: desktop and cloud clients upload research content to Storage directly, ungated by it.
  const url = process.env.SUPABASE_URL, key = tryServiceKey();
  if (!url || !key) return NextResponse.json({ error: 'integrity_verifier_setup_required' }, { status: 503 });
  try { return NextResponse.json(await verifyPendingContent({ url, key, limit: 20, budgetMs: 30_000 }), { headers: { 'Cache-Control': 'no-store' } }); }
  catch { return NextResponse.json({ error: 'integrity_verification_unavailable' }, { status: 502 }); }
}
