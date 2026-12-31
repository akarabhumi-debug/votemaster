'use client';

import { useMemo, useState } from 'react';
import {
  Ban,
  Check,
  Lock,
  Plus,
  Save,
  Search,
  Star,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import type { DraftVotePick, ParticipantItem, PublicRoomState } from '@/types';

interface VoteTabProps {
  room: PublicRoomState;
  myId: string;
  participants: ParticipantItem[];
  draftPicks: DraftVotePick[];
  hasUnsavedChanges: boolean;
  hasSavedVotes: boolean;
  saving: boolean;
  onAddPick: (candidateId: string) => void;
  onRemovePick: (candidateId: string) => void;
  onChangeScore: (candidateId: string, score: number) => void;
  onSaveBallot: () => void;
}

const MAX_PICKS = 3;

function getInitial(name: string): string {
  const trimmed = name.trim();
  return trimmed ? Array.from(trimmed)[0].toUpperCase() : '?';
}

export default function VoteTab({
  room,
  myId,
  participants,
  draftPicks,
  hasUnsavedChanges,
  hasSavedVotes,
  saving,
  onAddPick,
  onRemovePick,
  onChangeScore,
  onSaveBallot,
}: VoteTabProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const isClosed = room.status !== 'OPEN';
  const hasUnscoredPick = draftPicks.some((p) => p.score === null);

  const participantMap = useMemo(() => {
    const map = new Map<string, ParticipantItem>();
    for (const p of participants) {
      map.set(p.id, p);
    }
    return map;
  }, [participants]);

  const selectedIds = useMemo(
    () => new Set(draftPicks.map((p) => p.candidate_id)),
    [draftPicks]
  );

  const filteredParticipants = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return participants;
    return participants.filter((p) => p.name.toLowerCase().includes(q));
  }, [participants, searchQuery]);

  const slots = [0, 1, 2];

  return (
    <div className="space-y-4">
      {/* Closed Voting Notice */}
      {isClosed && (
        <div
          role="status"
          className="flex items-center gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-900"
        >
          <Lock className="h-5 w-5 shrink-0 text-amber-600" />
          <span>ขณะนี้ปิดรับโหวตแล้ว ไม่สามารถเพิ่มหรือแก้ไขโพยโหวตได้</span>
        </div>
      )}

      {/* Top Card: โพยของฉัน (X/3) */}
      <section className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-5">
        <div className="mb-3.5 flex items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-extrabold text-slate-900 sm:text-lg">
              โพยของฉัน ({draftPicks.length}/{MAX_PICKS})
            </h2>
            <p className="text-xs font-medium text-slate-500">
              เลือกได้สูงสุด 3 คน ให้คะแนน 1–5 ดาว (ห้ามให้คะแนนเท่ากัน)
            </p>
          </div>

          {hasUnsavedChanges ? (
            <span className="shrink-0 rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-800">
              ยังไม่บันทึก
            </span>
          ) : hasSavedVotes ? (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-800">
              <Check className="h-3.5 w-3.5" />
              บันทึกแล้ว
            </span>
          ) : null}
        </div>

        {/* 3 Ballot Slots */}
        <div className="space-y-2.5">
          {slots.map((slotIndex) => {
            const pick = draftPicks[slotIndex];
            const candidate = pick
              ? participantMap.get(pick.candidate_id)
              : undefined;

            if (!pick || !candidate) {
              return (
                <div
                  key={`empty-${slotIndex}`}
                  className="flex min-h-[64px] items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-slate-50/70 px-4 py-3 text-center text-xs font-medium text-slate-400"
                >
                  ช่องที่ {slotIndex + 1} — เลือกผู้เข้าชิงจาก Master List ด้านล่าง
                </div>
              );
            }

            return (
              <div
                key={pick.candidate_id}
                className={`rounded-2xl border p-3.5 transition ${
                  pick.score === null
                    ? 'border-amber-200 bg-amber-50/40'
                    : 'border-indigo-100 bg-indigo-50/40'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <div className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-sm font-bold text-white">
                      {getInitial(candidate.name)}
                      <span
                        aria-hidden="true"
                        className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full bg-emerald-500 ring-2 ring-white"
                      />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-sm font-bold text-slate-900">
                          {candidate.name}
                        </span>
                        {candidate.id === myId && (
                          <span className="shrink-0 rounded-full bg-indigo-100 px-2 py-0.5 text-[11px] font-bold text-indigo-700">
                            คุณ
                          </span>
                        )}
                      </div>
                      {pick.score === null ? (
                        <p className="text-xs font-semibold text-amber-700">
                          กรุณาเลือกคะแนน 1–5 ดาว
                        </p>
                      ) : (
                        <p className="text-xs font-semibold text-amber-600">
                          ให้คะแนน {pick.score} / 5 ดาว
                        </p>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={isClosed}
                    onClick={() => onRemovePick(pick.candidate_id)}
                    aria-label={`ลบ ${candidate.name} ออกจากโพย`}
                    className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl text-slate-400 transition hover:bg-rose-50 hover:text-rose-600 disabled:opacity-40"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>

                {/* 1-5 Star Tap Buttons (>= 44px touch targets, unique score per ballot) */}
                <div
                  role="radiogroup"
                  aria-label={`ให้คะแนน ${candidate.name}`}
                  className="mt-2.5 grid grid-cols-5 gap-1.5"
                >
                  {[1, 2, 3, 4, 5].map((starValue) => {
                    const isSelected = pick.score === starValue;
                    const takenByOther = draftPicks.some(
                      (other) =>
                        other.candidate_id !== pick.candidate_id &&
                        other.score === starValue
                    );

                    return (
                      <button
                        key={starValue}
                        type="button"
                        role="radio"
                        aria-checked={isSelected}
                        aria-label={
                          takenByOther
                            ? `${starValue} ดาว (ใช้กับคนอื่นแล้ว)`
                            : `${starValue} ดาว`
                        }
                        title={
                          takenByOther
                            ? 'คะแนนนี้ถูกใช้กับคนอื่นในโพยแล้ว'
                            : `ให้ ${starValue} ดาว`
                        }
                        disabled={isClosed || takenByOther}
                        onClick={() => onChangeScore(pick.candidate_id, starValue)}
                        className={`flex min-h-[46px] items-center justify-center gap-1 rounded-xl border text-xs font-bold transition active:scale-95 ${
                          isSelected
                            ? 'border-amber-500 bg-amber-400 text-slate-950 shadow-xs'
                            : takenByOther
                              ? 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-300 line-through'
                              : 'border-slate-200 bg-white text-slate-700 hover:border-amber-300 hover:bg-amber-50 disabled:opacity-50'
                        }`}
                      >
                        <Star
                          className={`h-4 w-4 ${
                            isSelected
                              ? 'fill-slate-950 text-slate-950'
                              : takenByOther
                                ? 'text-slate-300'
                                : 'text-amber-400'
                          }`}
                        />
                        <span>{starValue}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>

        {/* Save Ballot Button */}
        <button
          id="btn-save-ballot"
          type="button"
          disabled={
            isClosed ||
            saving ||
            hasUnscoredPick ||
            (!hasUnsavedChanges && hasSavedVotes)
          }
          onClick={onSaveBallot}
          className="mt-4 flex min-h-[50px] w-full items-center justify-center gap-2 rounded-2xl bg-indigo-600 px-5 text-sm font-bold text-white shadow-md shadow-indigo-500/20 transition hover:bg-indigo-700 active:scale-[0.99] disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500 disabled:shadow-none"
        >
          <Save className="h-4 w-4" />
          <span>
            {saving
              ? 'กำลังบันทึกโพยโหวต...'
              : hasUnscoredPick
                ? 'กรุณาเลือกคะแนนให้ครบก่อนบันทึก'
                : !hasUnsavedChanges && hasSavedVotes
                  ? 'บันทึกโพยโหวตแล้ว ✓'
                  : 'บันทึกโพยโหวต'}
          </span>
        </button>
      </section>

      {/* Bottom Card: Master List (ออนไลน์อยู่ N คน) */}
      <section className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-5">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-base font-extrabold text-slate-900 sm:text-lg">
            <Users className="h-5 w-5 text-indigo-600" />
            <span>Master List (ออนไลน์อยู่ {participants.length} คน)</span>
          </h2>
        </div>

        {/* Real-time search input */}
        <div className="relative mb-3.5">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            id="input-search-candidates"
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="ค้นหาชื่อผู้เข้าชิงที่ออนไลน์อยู่..."
            className="min-h-[46px] w-full rounded-2xl border border-slate-200 bg-slate-50 pl-10 pr-10 text-sm font-medium text-slate-900 placeholder:text-slate-400 transition focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-4 focus:ring-indigo-500/10"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="ล้างคำค้นหา"
              className="absolute right-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-200/60 hover:text-slate-600"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Participants List — ZERO Room Master visual distinction */}
        {filteredParticipants.length === 0 ? (
          <div className="rounded-2xl bg-slate-50 px-4 py-8 text-center text-sm font-medium text-slate-500">
            ไม่พบรายชื่อที่ตรงกับ &ldquo;{searchQuery}&rdquo;
          </div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {filteredParticipants.map((p) => {
              const isSelf = p.id === myId;
              const isSelected = selectedIds.has(p.id);
              const selfBlocked = isSelf && !room.allow_self_vote;
              const quotaFull = !isSelected && draftPicks.length >= MAX_PICKS;

              return (
                <li
                  key={p.id}
                  className="flex items-center justify-between gap-3 py-3 first:pt-1 last:pb-1"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-slate-100 text-sm font-bold text-slate-700">
                      {getInitial(p.name)}
                      <span
                        title="ออนไลน์"
                        className="absolute bottom-0 right-0 h-3 w-3 rounded-full bg-emerald-500 ring-2 ring-white"
                      />
                    </div>

                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-sm font-bold text-slate-900">
                          {p.name}
                        </span>
                        {isSelf && (
                          <span className="shrink-0 rounded-full bg-indigo-100 px-2 py-0.5 text-[11px] font-bold text-indigo-700">
                            คุณ
                          </span>
                        )}
                      </div>
                      <span className="text-xs font-medium text-emerald-600">
                        ออนไลน์อยู่
                      </span>
                    </div>
                  </div>

                  {/* Action Button (>= 44px tap target) */}
                  {selfBlocked ? (
                    <button
                      type="button"
                      disabled
                      className="flex min-h-[44px] shrink-0 cursor-not-allowed items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-100 px-3 text-xs font-semibold text-slate-400"
                    >
                      <Ban className="h-3.5 w-3.5" />
                      <span>โหวตตัวเองไม่ได้</span>
                    </button>
                  ) : isSelected ? (
                    <button
                      type="button"
                      disabled={isClosed}
                      onClick={() => onRemovePick(p.id)}
                      className="flex min-h-[44px] shrink-0 items-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 text-xs font-bold text-emerald-700 transition hover:bg-emerald-100 active:scale-95 disabled:opacity-50"
                    >
                      <span>เลือกแล้ว ✓</span>
                    </button>
                  ) : quotaFull ? (
                    <button
                      type="button"
                      disabled
                      className="flex min-h-[44px] shrink-0 cursor-not-allowed items-center rounded-xl border border-slate-200 bg-slate-100 px-3 text-xs font-semibold text-slate-400"
                    >
                      ครบ 3 ชื่อแล้ว
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={isClosed}
                      onClick={() => onAddPick(p.id)}
                      className="flex min-h-[44px] shrink-0 items-center gap-1 rounded-xl bg-indigo-600 px-4 text-xs font-bold text-white shadow-xs transition hover:bg-indigo-700 active:scale-95 disabled:opacity-40"
                    >
                      <Plus className="h-4 w-4" />
                      <span>เลือก</span>
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
