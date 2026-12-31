import { NextResponse } from 'next/server';
import { handleApiError } from '@/lib/api-response';
import { AppError, extractAuthHeaders } from '@/lib/security';
import { saveBallot } from '@/lib/store';
import type { VotePick } from '@/types';

export async function PUT(request: Request) {
  try {
    const auth = extractAuthHeaders(request);
    const body = await request.json().catch(() => null);
    if (!body || !Array.isArray(body.picks)) {
      throw new AppError('รูปแบบโพยโหวตไม่ถูกต้อง', 400, 'INVALID_BALLOT');
    }

    await saveBallot(auth, body.picks as VotePick[]);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
