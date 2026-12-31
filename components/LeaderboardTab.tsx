'use client';

import { useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  Lock,
  Star,
  Trophy,
  Users,
} from 'lucide-react';
import { buildCsvContent, buildSummaryText } from '@/lib/export';
import type { LeaderboardResponse, PublicRoomState } from '@/types';

interface LeaderboardTabProps {
  room: PublicRoomState;
  leaderboard: LeaderboardResponse;
  onNotify: (message: string, type?: 'success' | 'error' | 'info') => void;
}

function getRankBadgeStyle(rank: number, score: number): string {
  if (score === 0) return 'bg-slate-100 text-slate-500 border-slate-200';
  if (rank === 1)
    return 'bg-amber-100 text-amber-800 border-amber-300 shadow-xs';
  if (rank === 2) return 'bg-slate-200 text-slate-800 border-slate-300';
  if (rank === 3) return 'bg-orange-100 text-orange-800 border-orange-300';
  return 'bg-slate-100 text-slate-600 border-slate-200';
}

export default function LeaderboardTab({
  room,
  leaderboard,
  onNotify,
}: LeaderboardTabProps) {
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

  // Blind Fairness Locked Screen
  if (leaderboard.locked) {
    const progressPct =
      leaderboard.online_count > 0
        ? Math.min(
            100,
            Math.round(
              (leaderboard.submitted_count / leaderboard.online_count) * 100
            )
          )
        : 0;

    return (
      <section className="rounded-3xl border border-slate-200/80 bg-white px-6 py-10 text-center shadow-sm">
        <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-3xl bg-indigo-50 text-indigo-600">
          <Lock className="h-8 w-8" />
        </div>

        <h2 className="text-xl font-extrabold text-slate-900">
          ซ่อนผลโหวตเพื่อความยุติธรรม
        </h2>
        <p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-slate-600">
          ระหว่างที่เปิดโหวตอยู่ ระบบจะปกปิดคะแนนและอันดับทั้งหมดไว้โดยสมบูรณ์
          เพื่อความโปร่งใสและป้องกันการชี้นำผลโหวต
        </p>

        <div className="mx-auto mt-6 max-w-xs rounded-2xl border border-slate-200 bg-slate-50 p-4">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>ความคืบหน้าการโหวต</span>
            <span>{progressPct}%</span>
          </div>
          <p className="mt-1.5 text-lg font-extrabold text-slate-900">
            ส่งโหวตแล้ว {leaderboard.submitted_count} / {leaderboard.online_count}{' '}
            คน
          </p>
          <div className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-slate-200">
            <div
              className="h-full rounded-full bg-indigo-600 transition-all duration-500"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
      </section>
    );
  }

  const maxScore = leaderboard.entries.reduce(
    (max, item) => Math.max(max, item.total_score),
    0
  );

  const toggleExpand = (candidateId: string) => {
    setExpandedIds((prev) => ({ ...prev, [candidateId]: !prev[candidateId] }));
  };

  const handleCopySummary = async () => {
    const text = buildSummaryText(room.title, leaderboard.entries);
    try {
      await navigator.clipboard.writeText(text);
      onNotify('คัดลอกผลสรุปสำหรับ LINE / Teams แล้ว', 'success');
    } catch {
      onNotify('ไม่สามารถคัดลอกข้อความได้ กรุณาลองใหม่อีกครั้ง', 'error');
    }
  };

  const handleDownloadCsv = () => {
    const csv = buildCsvContent(leaderboard.entries);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const safeTitle = (room.title.trim() || 'VoteMaster').replace(
      /[^\wก-๙-]+/g,
      '_'
    );
    link.href = url;
    link.download = `${safeTitle}_results.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    onNotify('ดาวน์โหลดไฟล์ CSV (รองรับภาษาไทยใน Excel) แล้ว', 'success');
  };

  return (
    <div className="space-y-4">
      {/* Summary Header & Export Controls */}
      <section className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-base font-extrabold text-slate-900 sm:text-lg">
              <Trophy className="h-5 w-5 text-amber-500" />
              <span>สรุปอันดับคะแนน</span>
            </h2>
            <p className="mt-0.5 text-xs font-medium text-slate-500">
              ส่งโหวตแล้ว {leaderboard.submitted_count} /{' '}
              {leaderboard.online_count} คน · คะแนนรวม {leaderboard.total_points}{' '}
              คะแนน
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              id="btn-copy-summary"
              type="button"
              onClick={handleCopySummary}
              className="flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-xs font-bold text-slate-700 transition hover:bg-slate-100 active:scale-95"
            >
              <Copy className="h-4 w-4" />
              <span>คัดลอกผลสรุป</span>
            </button>
            <button
              id="btn-export-csv"
              type="button"
              onClick={handleDownloadCsv}
              className="flex min-h-[44px] items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 text-xs font-bold text-white shadow-xs transition hover:bg-indigo-700 active:scale-95"
            >
              <Download className="h-4 w-4" />
              <span>CSV</span>
            </button>
          </div>
        </div>
      </section>

      {/* Ranked Cards */}
      {leaderboard.entries.length === 0 ? (
        <div className="rounded-3xl border border-slate-200/80 bg-white p-8 text-center text-sm font-medium text-slate-500">
          ยังไม่มีผู้เข้าร่วมในห้อง
        </div>
      ) : (
        <div className="space-y-2.5">
          {leaderboard.entries.map((entry) => {
            const expanded = Boolean(expandedIds[entry.candidate_id]);
            const barWidth =
              maxScore > 0
                ? Math.max(4, Math.round((entry.total_score / maxScore) * 100))
                : 0;
            const showTieBadge = entry.is_tied && entry.total_score > 0;

            return (
              <div
                key={entry.candidate_id}
                className="overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-xs transition"
              >
                <button
                  type="button"
                  onClick={() => toggleExpand(entry.candidate_id)}
                  aria-expanded={expanded}
                  className="flex min-h-[76px] w-full flex-col gap-2.5 p-4 text-left transition hover:bg-slate-50/80 active:bg-slate-100/70"
                >
                  <div className="flex w-full items-center justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <span
                        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border text-sm font-extrabold ${getRankBadgeStyle(
                          entry.rank,
                          entry.total_score
                        )}`}
                      >
                        #{entry.rank}
                      </span>

                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="truncate text-base font-bold text-slate-900">
                            {entry.name}
                          </span>
                          {showTieBadge && (
                            <span className="shrink-0 rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-800">
                              อันดับ {entry.rank} ร่วม
                            </span>
                          )}
                        </div>
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-500">
                          <Users className="h-3.5 w-3.5" />
                          {entry.voter_count} คนโหวต
                        </span>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <div className="text-right">
                        <span className="text-lg font-extrabold text-indigo-700">
                          {entry.total_score}
                        </span>
                        <span className="ml-1 text-xs font-semibold text-slate-500">
                          คะแนน
                        </span>
                      </div>
                      {expanded ? (
                        <ChevronUp className="h-4 w-4 text-slate-400" />
                      ) : (
                        <ChevronDown className="h-4 w-4 text-slate-400" />
                      )}
                    </div>
                  </div>

                  {/* Proportional Score Bar */}
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${
                        entry.rank === 1 && entry.total_score > 0
                          ? 'bg-amber-400'
                          : entry.rank === 2 && entry.total_score > 0
                            ? 'bg-slate-400'
                            : entry.rank === 3 && entry.total_score > 0
                              ? 'bg-orange-400'
                              : 'bg-indigo-500'
                      }`}
                      style={{ width: `${barWidth}%` }}
                    />
                  </div>
                </button>

                {/* Expandable Voter Breakdown */}
                {expanded && (
                  <div className="border-t border-slate-100 bg-slate-50/70 px-4 py-3">
                    <p className="mb-2 text-xs font-bold text-slate-500">
                      รายละเอียดผู้ที่โหวตให้ {entry.name}
                    </p>
                    {entry.voters.length === 0 ? (
                      <p className="text-xs font-medium text-slate-400">
                        ยังไม่มีผู้โหวต
                      </p>
                    ) : (
                      <ul className="space-y-1.5">
                        {entry.voters.map((v) => (
                          <li
                            key={v.voter_id}
                            className="flex items-center justify-between rounded-xl bg-white px-3 py-2 text-xs shadow-2xs"
                          >
                            <span className="font-semibold text-slate-700">
                              {v.voter_name}
                            </span>
                            <span className="inline-flex items-center gap-1 font-bold text-amber-600">
                              <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-500" />
                              {v.score} ดาว
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
