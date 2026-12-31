import { NextResponse } from 'next/server';
import { handleApiError } from '@/lib/api-response';
import { extractAuthHeaders } from '@/lib/security';
import { getRoomSnapshot } from '@/lib/store';

export async function GET(request: Request) {
  try {
    const auth = extractAuthHeaders(request);
    const snapshot = await getRoomSnapshot(auth);
    return NextResponse.json(snapshot, {
      headers: {
        'Cache-Control': 'no-store, max-age=0',
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
