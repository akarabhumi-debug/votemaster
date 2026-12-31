import { NextResponse } from 'next/server';
import { AppError } from '@/lib/security';

export function handleApiError(error: unknown) {
  if (
    error &&
    typeof error === 'object' &&
    'digest' in error &&
    typeof (error as { digest?: unknown }).digest === 'string' &&
    (error as { digest: string }).digest.startsWith('NEXT_')
  ) {
    throw error;
  }

  if (error instanceof AppError) {
    return NextResponse.json(
      { error: error.message, code: error.code },
      { status: error.status }
    );
  }
  console.error('[VoteMaster API Error]', error);
  return NextResponse.json(
    { error: 'เกิดข้อผิดพลาดภายในระบบ กรุณาลองใหม่อีกครั้ง', code: 'INTERNAL_ERROR' },
    { status: 500 }
  );
}
