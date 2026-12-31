import { NextResponse } from 'next/server';
import { handleApiError } from '@/lib/api-response';
import { leaveRoom } from '@/lib/store';

/**
 * Supports both normal JSON fetch (3-step exit guard) and navigator.sendBeacon
 * (pagehide disconnect handler which may send text/plain or application/json).
 */
export async function POST(request: Request) {
  try {
    let participantId = request.headers.get('x-participant-id')?.trim() || '';
    let sessionToken = request.headers.get('x-session-token')?.trim() || '';

    if (!participantId || !sessionToken) {
      const rawText = await request.text();
      if (rawText) {
        try {
          const parsed = JSON.parse(rawText);
          if (typeof parsed.participantId === 'string') {
            participantId = parsed.participantId.trim();
          }
          if (typeof parsed.sessionToken === 'string') {
            sessionToken = parsed.sessionToken.trim();
          }
        } catch {
          // Ignore malformed beacon payload
        }
      }
    }

    if (!participantId || !sessionToken) {
      return NextResponse.json({ ok: true });
    }

    await leaveRoom({ participantId, sessionToken });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
