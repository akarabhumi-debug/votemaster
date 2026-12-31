'use client';

import { AlertTriangle, LogOut, ShieldAlert } from 'lucide-react';

interface ExitGuardModalProps {
  step: 0 | 1 | 2 | 3;
  leaving: boolean;
  onStay: () => void;
  onConfirmStep: () => void;
}

const STEP_COPY: Record<
  1 | 2 | 3,
  {
    title: string;
    description: string;
    confirmLabel: string;
    accentBg: string;
    accentText: string;
    confirmBtn: string;
  }
> = {
  1: {
    title: 'ต้องการออกจากห้องใช่ไหม?',
    description:
      'หากคุณออกจากห้อง ชื่อของคุณจะหายจาก Master List ทันที และคะแนนโหวตทั้งหมดที่คุณโหวต รวมถึงคะแนนที่เพื่อนโหวตให้คุณจะถูกรีเซ็ตทั้งหมด',
    confirmLabel: 'ยืนยันออก (1/3)',
    accentBg: 'bg-amber-100',
    accentText: 'text-amber-700',
    confirmBtn:
      'bg-amber-600 text-white hover:bg-amber-700 active:scale-[0.98]',
  },
  2: {
    title: 'ยืนยันอีกครั้งก่อนออกจากห้อง',
    description:
      'การออกจากห้องไม่สามารถย้อนกลับได้ หากคุณกลับเข้ามาใหม่จะต้องเริ่มต้นที่ 0 คะแนน และเพื่อนที่เคยโหวตให้คุณจะได้รับสิทธิ์โหวตคืนโดยอัตโนมัติ',
    confirmLabel: 'ยืนยันออก (2/3)',
    accentBg: 'bg-orange-100',
    accentText: 'text-orange-700',
    confirmBtn:
      'bg-orange-600 text-white hover:bg-orange-700 active:scale-[0.98]',
  },
  3: {
    title: 'ยืนยันครั้งสุดท้าย',
    description:
      'กด "ออกจากห้องทันที (3/3)" เพื่อลบชื่อและรีเซ็ตผลโหวตทั้งหมดของคุณออกจากห้องนี้เดี๋ยวนี้',
    confirmLabel: 'ออกจากห้องทันที (3/3)',
    accentBg: 'bg-rose-100',
    accentText: 'text-rose-700',
    confirmBtn:
      'bg-rose-600 text-white hover:bg-rose-700 active:scale-[0.98]',
  },
};

export default function ExitGuardModal({
  step,
  leaving,
  onStay,
  onConfirmStep,
}: ExitGuardModalProps) {
  if (step === 0) return null;

  const content = STEP_COPY[step];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="exit-guard-title"
      className="fixed inset-0 z-[60] flex items-end justify-center bg-slate-950/60 p-4 backdrop-blur-xs sm:items-center"
    >
      <div className="animate-stage-reveal w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl">
        {/* Progress indicator */}
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div
              className={`flex h-11 w-11 items-center justify-center rounded-2xl ${content.accentBg} ${content.accentText}`}
            >
              {step === 3 ? (
                <ShieldAlert className="h-6 w-6" />
              ) : (
                <AlertTriangle className="h-6 w-6" />
              )}
            </div>
            <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600">
              ขั้นตอนที่ {step} จาก 3
            </span>
          </div>

          <div className="flex gap-1.5" aria-hidden="true">
            {[1, 2, 3].map((dot) => (
              <span
                key={dot}
                className={`h-2 w-6 rounded-full transition-colors ${
                  dot <= step
                    ? step === 3
                      ? 'bg-rose-500'
                      : step === 2
                        ? 'bg-orange-500'
                        : 'bg-amber-500'
                    : 'bg-slate-200'
                }`}
              />
            ))}
          </div>
        </div>

        <h2
          id="exit-guard-title"
          className="text-lg font-bold tracking-tight text-slate-900"
        >
          {content.title}
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-slate-600">
          {content.description}
        </p>

        <div className="mt-6 flex flex-col gap-2.5 sm:flex-row-reverse">
          <button
            id="exit-guard-confirm-btn"
            type="button"
            disabled={leaving}
            onClick={onConfirmStep}
            className={`flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-2xl px-4 text-sm font-bold shadow-sm transition disabled:opacity-60 ${content.confirmBtn}`}
          >
            <LogOut className="h-4 w-4" />
            {leaving ? 'กำลังออกจากห้อง...' : content.confirmLabel}
          </button>

          <button
            id="exit-guard-stay-btn"
            type="button"
            disabled={leaving}
            onClick={onStay}
            className="flex min-h-[48px] flex-1 items-center justify-center rounded-2xl border border-slate-200 bg-slate-100 px-4 text-sm font-bold text-slate-800 transition hover:bg-slate-200 active:scale-[0.98] disabled:opacity-60"
          >
            อยู่ในห้องต่อ
          </button>
        </div>
      </div>
    </div>
  );
}
