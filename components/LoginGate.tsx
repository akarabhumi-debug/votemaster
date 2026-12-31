'use client';

import { useState, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowRight,
  KeyRound,
  Lock,
  ShieldCheck,
  Sparkles,
  User,
  Users,
} from 'lucide-react';
import type { LoginRole, SessionInfo } from '@/types';

interface LoginGateProps {
  onJoined: (session: SessionInfo, isRoomMaster: boolean) => void;
}

export default function LoginGate({ onJoined }: LoginGateProps) {
  const [role, setRole] = useState<LoginRole>('participant');
  const [name, setName] = useState('');
  const [secretCode, setSecretCode] = useState('');
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!name.trim()) {
      setError('กรุณากรอกชื่อที่แสดงของคุณ');
      return;
    }
    if (!secretCode.trim()) {
      setError('กรุณากรอกรหัสลับเข้าห้อง');
      return;
    }
    if (role === 'room_master' && !pin.trim()) {
      setError('กรุณากรอกรหัส PIN สำหรับ Room Master');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/join', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          secretCode: secretCode.trim(),
          role,
          pin: role === 'room_master' ? pin.trim() : undefined,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'ไม่สามารถเข้าห้องได้ กรุณาตรวจสอบข้อมูลอีกครั้ง');
        return;
      }

      onJoined(
        {
          participantId: data.participantId,
          name: data.name,
          sessionToken: data.sessionToken,
        },
        Boolean(data.isRoomMaster)
      );
    } catch {
      setError('ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้ กรุณาลองใหม่อีกครั้ง');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center bg-gradient-to-b from-indigo-50/70 via-slate-50 to-slate-100 px-4 py-8">
      <div className="w-full max-w-md">
        {/* Brand Header */}
        <div className="mb-6 text-center">
          <div className="mx-auto mb-3.5 flex h-16 w-16 items-center justify-center rounded-3xl bg-gradient-to-br from-indigo-600 to-purple-600 text-white shadow-lg shadow-indigo-500/25">
            <Sparkles className="h-8 w-8" />
          </div>
          <h1 className="text-3xl font-extrabold tracking-tight text-slate-900">
            VoteMaster
          </h1>
          <p className="mt-1.5 text-sm font-medium text-slate-600">
            ห้องโหวตสดแบบเรียลไทม์ พร้อมเวทีประกาศรางวัลพร้อมกันทุกหน้าจอ
          </p>
        </div>

        {/* Gate Card */}
        <section className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-xl shadow-slate-200/60 sm:p-6">
          {/* 2 Login Mode Tabs */}
          <div
            role="tablist"
            aria-label="เลือกรูปแบบการเข้าสู่ห้อง"
            className="mb-5 grid grid-cols-2 gap-1.5 rounded-2xl bg-slate-100 p-1.5"
          >
            <button
              id="tab-role-participant"
              role="tab"
              type="button"
              aria-selected={role === 'participant'}
              onClick={() => {
                setRole('participant');
                setError(null);
              }}
              className={`flex min-h-[44px] items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-2.5 text-[13px] font-bold transition sm:text-sm ${
                role === 'participant'
                  ? 'bg-white text-indigo-700 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Users className="h-4 w-4 shrink-0" />
              <span>ผู้เข้าร่วมโหวต</span>
            </button>
            <button
              id="tab-role-master"
              role="tab"
              type="button"
              aria-selected={role === 'room_master'}
              onClick={() => {
                setRole('room_master');
                setError(null);
              }}
              className={`flex min-h-[44px] items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-2.5 text-[13px] font-bold transition sm:text-sm ${
                role === 'room_master'
                  ? 'bg-white text-indigo-700 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ShieldCheck className="h-4 w-4 shrink-0" />
              <span>Room Master</span>
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Display Name */}
            <div>
              <label
                htmlFor="input-display-name"
                className="mb-1.5 block text-sm font-semibold text-slate-700"
              >
                ชื่อที่แสดง (Display Name)
              </label>
              <div className="relative">
                <User className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
                <input
                  id="input-display-name"
                  type="text"
                  autoComplete="nickname"
                  maxLength={60}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="เช่น ต้น, แพรว, นนท์"
                  className="min-h-[48px] w-full rounded-2xl border border-slate-200 bg-slate-50/60 pl-11 pr-4 text-base font-medium text-slate-900 placeholder:text-slate-400 transition focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-4 focus:ring-indigo-500/10"
                />
              </div>
            </div>

            {/* Secret Code */}
            <div>
              <label
                htmlFor="input-secret-code"
                className="mb-1.5 block text-sm font-semibold text-slate-700"
              >
                รหัสลับเข้าห้อง (Secret Code)
              </label>
              <div className="relative">
                <KeyRound className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
                <input
                  id="input-secret-code"
                  type="text"
                  autoCapitalize="characters"
                  autoComplete="off"
                  value={secretCode}
                  onChange={(e) => setSecretCode(e.target.value)}
                  placeholder="กรอกรหัสลับเพื่อเข้าห้อง"
                  className="min-h-[48px] w-full rounded-2xl border border-slate-200 bg-slate-50/60 pl-11 pr-4 text-base font-medium text-slate-900 placeholder:text-slate-400 transition focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-4 focus:ring-indigo-500/10"
                />
              </div>
            </div>

            {/* Room Master PIN */}
            {role === 'room_master' && (
              <div>
                <label
                  htmlFor="input-master-pin"
                  className="mb-1.5 block text-sm font-semibold text-slate-700"
                >
                  รหัส PIN สำหรับ Room Master
                </label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
                  <input
                    id="input-master-pin"
                    type="password"
                    inputMode="numeric"
                    autoComplete="off"
                    value={pin}
                    onChange={(e) => setPin(e.target.value)}
                    placeholder="กรอกรหัส PIN"
                    className="min-h-[48px] w-full rounded-2xl border border-slate-200 bg-slate-50/60 pl-11 pr-4 text-base font-medium tracking-widest text-slate-900 placeholder:tracking-normal placeholder:text-slate-400 transition focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-4 focus:ring-indigo-500/10"
                  />
                </div>
              </div>
            )}

            {/* Inline Error */}
            {error && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                <span>{error}</span>
              </div>
            )}

            {/* Submit Button */}
            <button
              id="btn-join-room"
              type="submit"
              disabled={submitting}
              className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-indigo-600 to-purple-600 px-5 text-base font-bold text-white shadow-md shadow-indigo-500/25 transition hover:brightness-105 active:scale-[0.99] disabled:opacity-60"
            >
              {submitting ? (
                'กำลังเข้าสู่ห้อง...'
              ) : (
                <>
                  <span>
                    {role === 'room_master'
                      ? 'เข้าห้องในฐานะผู้ควบคุมห้อง'
                      : 'เข้าสู่ห้องโหวต'}
                  </span>
                  <ArrowRight className="h-5 w-5" />
                </>
              )}
            </button>
          </form>

          {/* Policy note */}
          <div className="mt-5 rounded-2xl bg-slate-50 px-4 py-3 text-xs leading-relaxed text-slate-500">
            รายชื่อใน Master List จะแสดงเฉพาะผู้ที่ออนไลน์อยู่จริงเท่านั้น
            และหากออกจากห้องหรือปิดหน้าจอ ชื่อและคะแนนโหวตของคุณจะถูกรีเซ็ตโดยอัตโนมัติ
          </div>
        </section>
      </div>
    </main>
  );
}
