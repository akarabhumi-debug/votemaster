'use client';

import { useState } from 'react';
import {
  CheckCircle2,
  Lock,
  RotateCcw,
  Save,
  Settings2,
  Sparkles,
  Trash2,
  Trophy,
  Users,
} from 'lucide-react';
import type {
  LeaderboardResponse,
  ParticipantItem,
  PublicRoomState,
} from '@/types';

interface HostTabProps {
  room: PublicRoomState;
  participants: ParticipantItem[];
  onlineCount: number;
  submittedCount: number;
  leaderboard: LeaderboardResponse;
  busy: boolean;
  onUpdateTitle: (title: string) => Promise<void>;
  onToggleSelfVote: (allow: boolean) => Promise<void>;
  onStartCeremony: () => Promise<void>;
  onReopenVoting: () => Promise<void>;
}

export default function HostTab({
  room,
  participants,
  onlineCount,
  submittedCount,
  leaderboard,
  busy,
  onUpdateTitle,
  onToggleSelfVote,
  onStartCeremony,
  onReopenVoting,
}: HostTabProps) {
  const [titleDraft, setTitleDraft] = useState<string | null>(null);
  const [confirmCeremonyOpen, setConfirmCeremonyOpen] = useState(false);

  const titleInput = titleDraft ?? room.title;
  const isClosed = room.status === 'CLOSED';

  const handleSaveTitle = async () => {
    await onUpdateTitle(titleInput.trim());
    setTitleDraft(null);
  };

  const handleClearTitle = async () => {
    await onUpdateTitle('');
    setTitleDraft(null);
  };

  const handleConfirmCeremony = async () => {
    setConfirmCeremonyOpen(false);
    await onStartCeremony();
  };

  return (
    <div className="space-y-4">
      {/* 3 Stat Cards */}
      <section className="grid grid-cols-3 gap-2.5">
        <div className="rounded-3xl border border-slate-200/80 bg-white p-3.5 shadow-xs">
          <p className="text-[11px] font-semibold text-slate-500">ออนไลน์อยู่</p>
          <p className="mt-1 text-xl font-extrabold text-slate-900">
            {onlineCount}
            <span className="ml-1 text-xs font-semibold text-slate-500">คน</span>
          </p>
        </div>

        <div className="rounded-3xl border border-slate-200/80 bg-white p-3.5 shadow-xs">
          <p className="text-[11px] font-semibold text-slate-500">ส่งโหวตแล้ว</p>
          <p className="mt-1 text-xl font-extrabold text-indigo-700">
            {submittedCount}
            <span className="text-sm font-semibold text-slate-400">
              /{onlineCount}
            </span>
          </p>
        </div>

        <div className="rounded-3xl border border-slate-200/80 bg-white p-3.5 shadow-xs">
          <p className="text-[11px] font-semibold text-slate-500">
            {leaderboard.locked ? 'ซ่อนคะแนน' : 'คะแนนรวม'}
          </p>
          {leaderboard.locked ? (
            <p className="mt-1 flex items-center gap-1 text-base font-extrabold text-slate-700">
              <Lock className="h-4 w-4 text-amber-500" />
              <span>🔒</span>
            </p>
          ) : (
            <p className="mt-1 text-xl font-extrabold text-emerald-700">
              {leaderboard.total_points}
            </p>
          )}
        </div>
      </section>

      {/* Highlighted Dark Card: ปิดโหวตและประกาศรางวัล */}
      <section className="rounded-3xl bg-slate-900 p-5 text-white shadow-xl">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-400/15 px-3 py-1 text-xs font-bold text-amber-300">
              <Sparkles className="h-3.5 w-3.5" />
              <span>ควบคุมเวทีประกาศรางวัล</span>
            </div>
            <h2 className="mt-2.5 text-lg font-extrabold tracking-tight text-white">
              ปิดโหวตและประกาศรางวัล
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-300">
              {isClosed
                ? 'ขณะนี้ปิดรับโหวตแล้ว คุณสามารถเปิดโหวตรอบใหม่ได้ทุกเมื่อ'
                : 'เมื่อเปิดสวิตช์นี้ ทุกหน้าจอจะหยุดรับโหวตและเข้าสู่การนับถอยหลัง 3 → 2 → 1 เพื่อประกาศอันดับ 3, 2, 1 พร้อมกัน'}
            </p>
          </div>

          {/* Toggle Control */}
          <button
            id="toggle-close-and-award"
            type="button"
            role="switch"
            aria-checked={isClosed}
            aria-label="ปิดโหวตและประกาศรางวัล"
            disabled={busy}
            onClick={() => {
              if (!isClosed) {
                setConfirmCeremonyOpen(true);
              } else {
                onReopenVoting();
              }
            }}
            className={`relative mt-1 flex h-11 w-[72px] shrink-0 items-center rounded-full p-1 transition focus:outline-none focus:ring-4 focus:ring-amber-400/30 disabled:opacity-50 ${
              isClosed ? 'bg-amber-500' : 'bg-slate-700 hover:bg-slate-600'
            }`}
          >
            <span
              className={`flex h-9 w-9 items-center justify-center rounded-full bg-white text-slate-900 shadow-md transition-transform ${
                isClosed ? 'translate-x-7' : 'translate-x-0'
              }`}
            >
              <Trophy
                className={`h-4 w-4 ${
                  isClosed ? 'text-amber-600' : 'text-slate-500'
                }`}
              />
            </span>
          </button>
        </div>

        {isClosed && (
          <button
            id="btn-host-reopen-voting"
            type="button"
            disabled={busy}
            onClick={onReopenVoting}
            className="mt-4 flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl bg-white/10 px-4 text-sm font-bold text-white ring-1 ring-white/20 transition hover:bg-white/20 active:scale-[0.99] disabled:opacity-50"
          >
            <RotateCcw className="h-4 w-4" />
            <span>เปิดโหวตใหม่</span>
          </button>
        )}
      </section>

      {/* Room Settings Card */}
      <section className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-5">
        <h2 className="mb-4 flex items-center gap-2 text-base font-extrabold text-slate-900">
          <Settings2 className="h-5 w-5 text-indigo-600" />
          <span>ตั้งค่าห้อง</span>
        </h2>

        {/* Editable Room Title */}
        <div>
          <label
            htmlFor="input-room-title"
            className="mb-1.5 block text-xs font-bold text-slate-700"
          >
            ชื่อห้อง (เว้นว่างเพื่อแสดง &ldquo;VoteMaster&rdquo;)
          </label>
          <input
            id="input-room-title"
            type="text"
            maxLength={80}
            value={titleInput}
            onChange={(e) => setTitleDraft(e.target.value)}
            placeholder="เช่น ปาร์ตี้ปีใหม่ 2026 / รางวัลขวัญใจทีม"
            className="min-h-[46px] w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 text-sm font-medium text-slate-900 placeholder:text-slate-400 transition focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-4 focus:ring-indigo-500/10"
          />
          <div className="mt-2.5 flex gap-2">
            <button
              id="btn-save-room-title"
              type="button"
              disabled={busy}
              onClick={handleSaveTitle}
              className="flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-4 text-xs font-bold text-white transition hover:bg-indigo-700 active:scale-95 disabled:opacity-50"
            >
              <Save className="h-4 w-4" />
              <span>บันทึกชื่อห้อง</span>
            </button>
            <button
              id="btn-clear-room-title"
              type="button"
              disabled={busy}
              onClick={handleClearTitle}
              className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-4 text-xs font-bold text-slate-600 transition hover:bg-slate-100 active:scale-95 disabled:opacity-50"
            >
              <Trash2 className="h-4 w-4" />
              <span>ล้างชื่อห้อง</span>
            </button>
          </div>
        </div>

        {/* allow_self_vote toggle */}
        <div className="mt-5 flex items-center justify-between gap-4 border-t border-slate-100 pt-4">
          <div className="min-w-0">
            <p className="text-sm font-bold text-slate-900">
              อนุญาตให้โหวตตัวเอง
            </p>
            <p className="mt-0.5 text-xs leading-relaxed text-slate-500">
              หากปิด ระบบจะลบคะแนนที่ผู้เข้าร่วมโหวตให้ตัวเองออกโดยอัตโนมัติ
            </p>
          </div>

          <button
            id="toggle-allow-self-vote"
            type="button"
            role="switch"
            aria-checked={room.allow_self_vote}
            aria-label="อนุญาตให้โหวตตัวเอง"
            disabled={busy}
            onClick={() => onToggleSelfVote(!room.allow_self_vote)}
            className={`relative flex h-9 w-16 shrink-0 items-center rounded-full p-1 transition disabled:opacity-50 ${
              room.allow_self_vote ? 'bg-indigo-600' : 'bg-slate-300'
            }`}
          >
            <span
              className={`h-7 w-7 rounded-full bg-white shadow-sm transition-transform ${
                room.allow_self_vote ? 'translate-x-7' : 'translate-x-0'
              }`}
            />
          </button>
        </div>
      </section>

      {/* Live Online Participants List (NO manual-add form, NO RM badge) */}
      <section className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-5">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-base font-extrabold text-slate-900">
            <Users className="h-5 w-5 text-indigo-600" />
            <span>ผู้เข้าร่วมออนไลน์ ({participants.length} คน)</span>
          </h2>
          <span className="text-xs font-medium text-slate-400">
            อัปเดตสดอัตโนมัติ
          </span>
        </div>

        <ul className="divide-y divide-slate-100">
          {participants.map((p) => {
            const count = p.votes_cast_count ?? 0;
            const voted = count > 0;
            return (
              <li
                key={p.id}
                className="flex items-center justify-between gap-3 py-3 first:pt-1 last:pb-1"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span
                    aria-hidden="true"
                    className="h-2.5 w-2.5 shrink-0 rounded-full bg-emerald-500"
                  />
                  <span className="truncate text-sm font-bold text-slate-900">
                    {p.name}
                  </span>
                </div>

                <span
                  className={`inline-flex shrink-0 items-center gap-1 rounded-full px-3 py-1 text-xs font-bold ${
                    voted
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-slate-100 text-slate-500'
                  }`}
                >
                  {voted && <CheckCircle2 className="h-3.5 w-3.5" />}
                  โหวตแล้ว {count}/3
                </span>
              </li>
            );
          })}
        </ul>
      </section>

      {/* Confirmation Modal for Closing Vote & Starting Award Ceremony */}
      {confirmCeremonyOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-ceremony-title"
          className="fixed inset-0 z-[60] flex items-end justify-center bg-slate-950/65 p-4 backdrop-blur-xs sm:items-center"
        >
          <div className="animate-stage-reveal w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-100 text-amber-700">
              <Trophy className="h-6 w-6" />
            </div>

            <h3
              id="confirm-ceremony-title"
              className="text-lg font-extrabold text-slate-900"
            >
              ยืนยันปิดโหวตและประกาศรางวัล?
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              ขณะนี้มีผู้ส่งโหวตแล้ว{' '}
              <strong className="text-slate-900">
                {submittedCount} / {onlineCount} คน
              </strong>{' '}
              เมื่อกดยืนยัน ระบบจะปิดรับโหวตทันทีและเริ่มนับถอยหลังประกาศรางวัลพร้อมกันทุกหน้าจอ
            </p>

            <div className="mt-6 flex flex-col gap-2.5 sm:flex-row-reverse">
              <button
                id="btn-confirm-start-ceremony"
                type="button"
                disabled={busy}
                onClick={handleConfirmCeremony}
                className="flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-2xl bg-slate-900 px-4 text-sm font-bold text-white shadow-md transition hover:bg-slate-800 active:scale-[0.98]"
              >
                <Sparkles className="h-4 w-4 text-amber-400" />
                <span>ยืนยัน (OK)</span>
              </button>
              <button
                id="btn-cancel-start-ceremony"
                type="button"
                onClick={() => setConfirmCeremonyOpen(false)}
                className="flex min-h-[48px] flex-1 items-center justify-center rounded-2xl border border-slate-200 bg-slate-100 px-4 text-sm font-bold text-slate-700 transition hover:bg-slate-200"
              >
                ยกเลิก
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
