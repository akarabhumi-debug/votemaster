import { NextResponse } from 'next/server';
import { handleApiError } from '@/lib/api-response';
import { extractAuthHeaders } from '@/lib/security';
import { heartbeatSession } from '@/lib/store';

export async function POST(request: Request) {
  try {
    const auth = extractAuthHeaders(request);
    const result = await heartbeatSession(auth, false);
    if (!result.alive) {
      return NextResponse.json(
        {
          error: 'เซสชันของคุณสิ้นสุดลงแล้ว กรุณาเข้าห้องใหม่อีกครั้ง',
          code: 'SESSION_EXPIRED',
        },
        { status: 401 }
      );
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
