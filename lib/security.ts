import crypto from 'crypto';

export function generateSessionToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

export function hashSessionToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function normalizeDisplayName(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLowerCase();
}

export function cleanDisplayName(name: string): string {
  return name.trim().replace(/\s+/g, ' ');
}

function safeStringEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) {
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Validates the room Secret Code case-insensitively on the server.
 */
export function validateSecretCode(input: string): boolean {
  const expected = (process.env.ROOM_SECRET_CODE || 'SR').trim().toLowerCase();
  const actual = input.trim().toLowerCase();
  return actual.length > 0 && safeStringEqual(actual, expected);
}

/**
 * Validates the Room Master PIN on the server.
 */
export function validateMasterPin(input: string): boolean {
  const expected = (process.env.ROOM_MASTER_PIN || '3333').trim();
  const actual = input.trim();
  return actual.length > 0 && safeStringEqual(actual, expected);
}

export class AppError extends Error {
  status: number;
  code: string;

  constructor(message: string, status = 400, code = 'BAD_REQUEST') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function extractAuthHeaders(request: Request): {
  participantId: string;
  sessionToken: string;
} {
  const participantId = request.headers.get('x-participant-id')?.trim() || '';
  const sessionToken = request.headers.get('x-session-token')?.trim() || '';

  if (!participantId || !sessionToken) {
    throw new AppError(
      'เซสชันไม่ถูกต้อง กรุณาเข้าห้องใหม่อีกครั้ง',
      401,
      'UNAUTHORIZED'
    );
  }

  return { participantId, sessionToken };
}
