import { NextResponse } from 'next/server';
import { handleApiError } from '@/lib/api-response';
import { AppError, extractAuthHeaders } from '@/lib/security';
import { updateRoomSettings } from '@/lib/store';

export async function PATCH(request: Request) {
  try {
    const auth = extractAuthHeaders(request);
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      throw new AppError('ข้อมูลการตั้งค่าไม่ถูกต้อง', 400, 'INVALID_BODY');
    }

    await updateRoomSettings(auth, {
      ...(typeof body.title === 'string' ? { title: body.title } : {}),
      ...(typeof body.allow_self_vote === 'boolean'
        ? { allow_self_vote: body.allow_self_vote }
        : {}),
    });

    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
