import { NextResponse } from 'next/server';
import { handleApiError } from '@/lib/api-response';
import { AppError, validateMasterPin, validateSecretCode } from '@/lib/security';
import { joinRoom } from '@/lib/store';
import type { LoginRole } from '@/types';

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      throw new AppError('ข้อมูลเข้าสู่ระบบไม่ถูกต้อง', 400, 'INVALID_BODY');
    }

    const name = typeof body.name === 'string' ? body.name : '';
    const secretCode = typeof body.secretCode === 'string' ? body.secretCode : '';
    const role: LoginRole =
      body.role === 'room_master' ? 'room_master' : 'participant';
    const pin = typeof body.pin === 'string' ? body.pin : '';

    if (!name.trim()) {
      throw new AppError('กรุณากรอกชื่อที่แสดง', 400, 'NAME_REQUIRED');
    }

    if (!validateSecretCode(secretCode)) {
      throw new AppError(
        'รหัสลับเข้าห้องไม่ถูกต้อง กรุณาตรวจสอบอีกครั้ง',
        401,
        'INVALID_SECRET_CODE'
      );
    }

    if (role === 'room_master' && !validateMasterPin(pin)) {
      throw new AppError(
        'รหัส PIN ของ Room Master ไม่ถูกต้อง',
        401,
        'INVALID_PIN'
      );
    }

    const result = await joinRoom({ name, role });
    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
