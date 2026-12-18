import { NextResponse } from 'next/server';
import { db, isDatabaseConfigured, tables } from '@/lib/db';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const NO_STORE = { 'Cache-Control': 'no-store, max-age=0' };

/**
 * Keeps the Supabase free-tier database from being paused for inactivity.
 *
 * Supabase pauses a free project after a week without activity, which takes
 * the results lookup and the admin portal down with it. This route runs a real
 * query against an application table, so every call counts as activity.
 *
 * Two schedulers call it:
 *  - `.github/workflows/keepalive.yml` every 10 minutes (free on a public repo);
 *  - the cron in `vercel.json` once a day, the most the Hobby plan allows, as a
 *    backstop if GitHub ever disables the scheduled workflow.
 *
 * It returns nothing about the data itself, only whether the database answered.
 */
export async function GET() {
  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      { ok: false, error: 'DATABASE_URL is not configured.' },
      { status: 503, headers: NO_STORE }
    );
  }

  const started = Date.now();
  try {
    const sql = db();
    const t = tables(sql);
    await sql`select 1 from ${t.admins} limit 1`;

    return NextResponse.json(
      { ok: true, at: new Date().toISOString(), ms: Date.now() - started },
      { headers: NO_STORE }
    );
  } catch (error) {
    console.error('Keep-alive query failed:', error);
    return NextResponse.json(
      { ok: false, error: 'The database did not respond.' },
      { status: 502, headers: NO_STORE }
    );
  }
}
