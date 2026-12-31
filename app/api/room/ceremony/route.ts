import { NextResponse } from 'next/server';
import { handleApiError } from '@/lib/api-response';
import { AppError, extractAuthHeaders } from '@/lib/security';
import { controlAwardCeremony } from '@/lib/store';
import type { AwardPhase } from '@/types';

export async function POST(request: Request) {
  try {
    const auth = extractAuthHeaders(request);
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      throw new AppError('คำสั่งไม่ถูกต้อง', 400, 'INVALID_BODY');
    }

    const action = body.action;
    if (action !== 'start' && action !== 'advance' && action !== 'reopen') {
      throw new AppError('คำสั่งควบคุมการประกาศรางวัลไม่ถูกต้อง', 400, 'INVALID_ACTION');
    }

    const targetPhase =
      typeof body.targetPhase === 'string'
        ? (body.targetPhase as AwardPhase)
        : undefined;

    await controlAwardCeremony(auth, action, targetPhase);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
