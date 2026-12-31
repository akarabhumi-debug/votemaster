import { NextResponse } from 'next/server';
import { handleApiError } from '@/lib/api-response';
import { extractAuthHeaders } from '@/lib/security';
import { heartbeatSession } from '@/lib/store';

/**
 * Triggered when Supabase Realtime Presence detects a peer leaving,
 * ensuring stale sessions without pagehide beacons are reaped promptly.
 */
export async function POST(request: Request) {
  try {
    const auth = extractAuthHeaders(request);
    await heartbeatSession(auth, true);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
