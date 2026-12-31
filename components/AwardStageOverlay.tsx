'use client';

import { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Award,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  Medal,
  RotateCcw,
  Sparkles,
  Star,
  Trophy,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import ConfettiCanvas from '@/components/ConfettiCanvas';
import { buildCsvContent, buildSummaryText } from '@/lib/export';
import {
  clearScheduledSounds,
  getAudioMuted,
  playAudioTestChime,
  playCountdownTick,
  playRank1ChampionFanfare,
  playRank2Reveal,
  playRank3Reveal,
  playSummaryChord,
  setAudioMuted,
  unlockAudio,
} from '@/lib/sound';
import type {
  AwardPhase,
  LeaderboardEntry,
  LeaderboardResponse,
  PublicRoomState,
} from '@/types';

interface AwardStageOverlayProps {
  room: PublicRoomState;
  isRoomMaster: boolean;
  leaderboard: LeaderboardResponse;
  busy: boolean;
  onAdvancePhase: (nextPhase: AwardPhase) => Promise<void>;
  onReopenVoting: () => Promise<void>;
  onNotify: (message: string, type?: 'success' | 'error' | 'info') => void;
}

const RANK_CONFIG: Record<
  'RANK_3' | 'RANK_2' | 'RANK_1',
  {
    rank: number;
    heading: string;
    subtitle: string;
    badgeBg: string;
    cardStyle: string;
    scoreColor: string;
    nextPhase: AwardPhase;
    nextLabel: string;
  }
> = {
  RANK_3: {
    rank: 3,
    heading: 'รางวัลอันดับที่ 3',
    subtitle: 'ขอแสดงความยินดีกับผู้ได้รับคะแนนโหวตอันดับ 3',
    badgeBg: 'bg-orange-500/20 text-orange-300 ring-1 ring-orange-400/40',
    cardStyle: 'border-orange-400/30 bg-slate-900/90',
    scoreColor: 'text-orange-300',
    nextPhase: 'RANK_2',
    nextLabel: 'ถัดไป (ประกาศอันดับ 2) →',
  },
  RANK_2: {
    rank: 2,
    heading: 'รางวัลอันดับที่ 2',
    subtitle: 'รองชนะเลิศอันดับ 1 — ยอดเยี่ยมมาก!',
    badgeBg: 'bg-slate-200/20 text-slate-100 ring-1 ring-slate-300/40',
    cardStyle: 'border-slate-300/35 bg-slate-900/90',
    scoreColor: 'text-slate-100',
    nextPhase: 'RANK_1',
    nextLabel: 'ถัดไป (ประกาศอันดับ 1) →',
  },
  RANK_1: {
    rank: 1,
    heading: 'รางวัลชนะเลิศ อันดับที่ 1',
    subtitle: 'สุดยอดขวัญใจประจำห้องในรอบนี้!',
    badgeBg: 'bg-amber-400/20 text-amber-300 ring-1 ring-amber-300/50',
    cardStyle:
      'border-amber-400/60 bg-gradient-to-b from-amber-500/15 to-slate-900/95 animate-gold-shimmer',
    scoreColor: 'text-amber-300',
    nextPhase: 'SUMMARY',
    nextLabel: 'ดูสรุปผลทั้งหมด →',
  },
};

function SoundToggleButton({
  muted,
  onToggle,
}: {
  muted: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      id="btn-toggle-ceremony-sound"
      type="button"
      onClick={onToggle}
      aria-label={muted ? 'เปิดเสียงเอฟเฟกต์' : 'ปิดเสียงเอฟเฟกต์'}
      className={`fixed right-4 top-4 z-[60] flex min-h-[44px] items-center gap-1.5 rounded-full border px-3.5 text-xs font-bold shadow-lg backdrop-blur-md transition active:scale-95 ${
        muted
          ? 'border-white/15 bg-slate-900/85 text-slate-300 hover:bg-slate-800'
          : 'border-amber-400/40 bg-amber-400/15 text-amber-200 hover:bg-amber-400/25'
      }`}
    >
      {muted ? (
        <>
          <VolumeX className="h-4 w-4" />
          <span>ปิดเสียง</span>
        </>
      ) : (
        <>
          <Volume2 className="h-4 w-4" />
          <span>เปิดเสียง</span>
        </>
      )}
    </button>
  );
}

function CountdownStage({
  displayTitle,
  isRoomMaster,
  busy,
  muted,
  onToggleMute,
  onAdvancePhase,
}: {
  displayTitle: string;
  isRoomMaster: boolean;
  busy: boolean;
  muted: boolean;
  onToggleMute: () => void;
  onAdvancePhase: (nextPhase: AwardPhase) => Promise<void>;
}) {
  const [countdownNum, setCountdownNum] = useState<number>(3);
  const advancedRef = useRef(false);

  useEffect(() => {
    playCountdownTick(3);
    const t2 = window.setTimeout(() => {
      setCountdownNum(2);
      playCountdownTick(2);
    }, 1000);
    const t1 = window.setTimeout(() => {
      setCountdownNum(1);
      playCountdownTick(1);
    }, 2000);
    const tDone = window.setTimeout(() => {
      if (isRoomMaster && !advancedRef.current) {
        advancedRef.current = true;
        onAdvancePhase('RANK_3');
      }
    }, 3100);

    return () => {
      window.clearTimeout(t2);
      window.clearTimeout(t1);
      window.clearTimeout(tDone);
    };
  }, [isRoomMaster, onAdvancePhase]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="นับถอยหลังประกาศรางวัล"
      className="fixed inset-0 z-50 flex flex-col items-center justify-center overflow-hidden bg-slate-950 px-6 text-center text-white"
    >
      <SoundToggleButton muted={muted} onToggle={onToggleMute} />

      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(251,191,36,0.16)_0%,rgba(2,6,23,0)_65%)]"
      />

      <div className="relative z-10 flex flex-col items-center">
        <span className="inline-flex items-center gap-2 rounded-full border border-amber-400/30 bg-amber-400/10 px-4 py-1.5 text-xs font-bold tracking-wide text-amber-300">
          <Sparkles className="h-4 w-4" />
          <span>{displayTitle}</span>
        </span>

        <p className="mt-6 text-base font-semibold text-slate-300 sm:text-lg">
          ปิดรับโหวตแล้ว เตรียมพบกับผู้ได้รับรางวัล...
        </p>

        <div className="my-8 flex h-44 w-44 items-center justify-center rounded-full border border-amber-400/25 bg-slate-900/80 shadow-2xl shadow-amber-500/10">
          <span
            key={countdownNum}
            className="animate-countdown-pop text-8xl font-black tracking-tight text-amber-400"
          >
            {countdownNum}
          </span>
        </div>

        {isRoomMaster && (
          <button
            id="btn-skip-countdown"
            type="button"
            disabled={busy}
            onClick={() => {
              advancedRef.current = true;
              onAdvancePhase('RANK_3');
            }}
            className="mt-4 min-h-[44px] rounded-2xl border border-white/15 bg-white/10 px-5 text-xs font-bold text-slate-200 transition hover:bg-white/20"
          >
            ไปประกาศอันดับ 3 ทันที →
          </button>
        )}
      </div>
    </div>
  );
}

export default function AwardStageOverlay({
  room,
  isRoomMaster,
  leaderboard,
  busy,
  onAdvancePhase,
  onReopenVoting,
  onNotify,
}: AwardStageOverlayProps) {
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [muted, setMuted] = useState<boolean>(() => getAudioMuted());

  const phase = room.award_phase;
  const isStageActive = room.status === 'CLOSED' && phase !== 'IDLE';
  const entries: LeaderboardEntry[] = leaderboard.locked
    ? []
    : leaderboard.entries;
  const displayTitle = room.title.trim() || 'VoteMaster';

  // Play phase-specific ceremony sound effects whenever the active stage phase changes
  useEffect(() => {
    if (!isStageActive) {
      clearScheduledSounds();
      return;
    }

    if (phase === 'RANK_3') {
      playRank3Reveal();
    } else if (phase === 'RANK_2') {
      playRank2Reveal();
    } else if (phase === 'RANK_1') {
      playRank1ChampionFanfare();
    } else if (phase === 'SUMMARY') {
      playSummaryChord();
    }

    return () => {
      clearScheduledSounds();
    };
  }, [isStageActive, phase]);

  const handleToggleMute = () => {
    const nextMuted = !muted;
    setMuted(nextMuted);
    setAudioMuted(nextMuted);
    if (!nextMuted) {
      unlockAudio();
      playAudioTestChime();
    }
  };

  if (!isStageActive) {
    return null;
  }

  const handleCopySummary = async () => {
    const text = buildSummaryText(room.title, entries);
    try {
      await navigator.clipboard.writeText(text);
      onNotify('คัดลอกผลสรุปสำหรับ LINE / Teams แล้ว', 'success');
    } catch {
      onNotify('ไม่สามารถคัดลอกข้อความได้ กรุณาลองใหม่อีกครั้ง', 'error');
    }
  };

  const handleDownloadCsv = () => {
    const csv = buildCsvContent(entries);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const safeTitle = displayTitle.replace(/[^\wก-๙-]+/g, '_');
    link.href = url;
    link.download = `${safeTitle}_results.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    onNotify('ดาวน์โหลดไฟล์ CSV แล้ว', 'success');
  };

  // ===========================================================================
  // Phase 1: COUNTDOWN
  // ===========================================================================
  if (phase === 'COUNTDOWN') {
    return (
      <CountdownStage
        displayTitle={displayTitle}
        isRoomMaster={isRoomMaster}
        busy={busy}
        muted={muted}
        onToggleMute={handleToggleMute}
        onAdvancePhase={onAdvancePhase}
      />
    );
  }

  // ===========================================================================
  // Phases 2, 3, 4: RANK_3, RANK_2, RANK_1
  // ===========================================================================
  if (phase === 'RANK_3' || phase === 'RANK_2' || phase === 'RANK_1') {
    const cfg = RANK_CONFIG[phase];
    const winners = entries.filter(
      (e) => e.rank === cfg.rank && e.total_score > 0
    );
    const isRank1 = phase === 'RANK_1';

    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-label={cfg.heading}
        className="fixed inset-0 z-50 flex flex-col overflow-y-auto bg-slate-950 text-white"
      >
        <SoundToggleButton muted={muted} onToggle={handleToggleMute} />

        {/* HTML5 Canvas Confetti on Rank 1 Champion reveal */}
        <ConfettiCanvas active={isRank1} />

        {/* Radial golden/silver/bronze stage spotlight */}
        <div
          aria-hidden="true"
          className={`pointer-events-none fixed inset-0 ${
            isRank1
              ? 'bg-[radial-gradient(circle_at_top,rgba(251,191,36,0.22)_0%,rgba(2,6,23,0)_62%)]'
              : phase === 'RANK_2'
                ? 'bg-[radial-gradient(circle_at_top,rgba(226,232,240,0.14)_0%,rgba(2,6,23,0)_62%)]'
                : 'bg-[radial-gradient(circle_at_top,rgba(251,146,60,0.16)_0%,rgba(2,6,23,0)_62%)]'
          }`}
        />

        <div className="relative z-10 mx-auto flex min-h-dvh w-full max-w-lg flex-col justify-between px-5 py-8">
          {/* Top Stage Header */}
          <div className="text-center">
            <p className="text-xs font-bold tracking-wider text-slate-400">
              {displayTitle}
            </p>
            <div className="mt-4 flex justify-center">
              <span
                className={`inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-sm font-extrabold ${cfg.badgeBg}`}
              >
                {isRank1 ? (
                  <Trophy className="h-4 w-4" />
                ) : phase === 'RANK_2' ? (
                  <Medal className="h-4 w-4" />
                ) : (
                  <Award className="h-4 w-4" />
                )}
                <span>{cfg.heading}</span>
              </span>
            </div>
            <p className="mt-2.5 text-sm font-medium text-slate-300">
              {cfg.subtitle}
            </p>
          </div>

          {/* Winner Cards */}
          <div key={phase} className="animate-stage-reveal my-8 space-y-3.5">
            {winners.length === 0 ? (
              <div className="rounded-3xl border border-white/10 bg-slate-900/70 p-8 text-center">
                <p className="text-base font-bold text-slate-300">
                  ไม่มีผู้ได้รับรางวัลในอันดับที่ {cfg.rank}
                </p>
                <p className="mt-1 text-xs text-slate-400">
                  จำนวนกลุ่มคะแนนในรอบนี้ไม่ถึงอันดับที่ {cfg.rank}
                </p>
              </div>
            ) : (
              winners.map((winner) => (
                <div
                  key={winner.candidate_id}
                  className={`rounded-3xl border p-6 text-center shadow-2xl ${cfg.cardStyle}`}
                >
                  {winner.is_tied && (
                    <div className="mb-3 inline-flex items-center rounded-full bg-amber-400/20 px-3 py-1 text-xs font-extrabold text-amber-300">
                      อันดับ {winner.rank} ร่วม
                    </div>
                  )}

                  <h2 className="text-3xl font-black tracking-tight text-white sm:text-4xl">
                    {winner.name}
                  </h2>

                  <div className="mt-4 flex items-center justify-center gap-5">
                    <div className="flex items-baseline gap-1.5">
                      <span
                        className={`text-4xl font-black ${cfg.scoreColor}`}
                      >
                        {winner.total_score}
                      </span>
                      <span className="text-sm font-bold text-slate-400">
                        คะแนน
                      </span>
                    </div>

                    <span
                      aria-hidden="true"
                      className="h-6 w-px bg-white/15"
                    />

                    <div className="flex items-center gap-1.5 text-sm font-bold text-slate-300">
                      <Users className="h-4 w-4 text-slate-400" />
                      <span>{winner.voter_count} คนโหวต</span>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Bottom Stage Control Bar */}
          <div className="pb-2">
            {isRoomMaster ? (
              <button
                id={`btn-advance-from-${phase.toLowerCase()}`}
                type="button"
                disabled={busy}
                onClick={() => onAdvancePhase(cfg.nextPhase)}
                className="flex min-h-[54px] w-full items-center justify-center gap-2 rounded-2xl bg-amber-400 px-6 text-base font-extrabold text-slate-950 shadow-lg shadow-amber-400/25 transition hover:bg-amber-300 active:scale-[0.98] disabled:opacity-60"
              >
                <span>{busy ? 'กำลังดำเนินการ...' : cfg.nextLabel}</span>
                {!busy && <ArrowRight className="h-5 w-5" />}
              </button>
            ) : (
              <div className="rounded-2xl border border-white/10 bg-white/5 px-4 py-3.5 text-center text-sm font-semibold text-slate-300">
                รอผู้ควบคุมห้องกดประกาศอันดับถัดไป...
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // ===========================================================================
  // Phase 5: SUMMARY
  // ===========================================================================
  const maxScore = entries.reduce((m, e) => Math.max(m, e.total_score), 0);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="สรุปผลการประกาศรางวัลทั้งหมด"
      className="fixed inset-0 z-50 overflow-y-auto bg-slate-950 text-white"
    >
      <SoundToggleButton muted={muted} onToggle={handleToggleMute} />

      <div className="mx-auto flex min-h-dvh w-full max-w-lg flex-col px-4 py-6 sm:px-5">
        {/* Header */}
        <div className="text-center">
          <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-3xl bg-amber-400/15 text-amber-300 ring-1 ring-amber-400/35">
            <Trophy className="h-7 w-7" />
          </div>
          <h2 className="text-2xl font-black tracking-tight text-white">
            สรุปผลโหวตทั้งหมด
          </h2>
          <p className="mt-1 text-sm font-medium text-slate-400">
            {displayTitle} · ส่งโหวตแล้ว {leaderboard.submitted_count} /{' '}
            {leaderboard.online_count} คน
          </p>
        </div>

        {/* Action Buttons */}
        <div className="mt-5 grid grid-cols-2 gap-2.5">
          <button
            id="btn-stage-copy-summary"
            type="button"
            onClick={handleCopySummary}
            className="flex min-h-[48px] items-center justify-center gap-2 rounded-2xl border border-white/15 bg-white/10 px-4 text-sm font-bold text-white transition hover:bg-white/15 active:scale-[0.98]"
          >
            <Copy className="h-4 w-4" />
            <span>คัดลอกผลสรุป</span>
          </button>

          <button
            id="btn-stage-download-csv"
            type="button"
            onClick={handleDownloadCsv}
            className="flex min-h-[48px] items-center justify-center gap-2 rounded-2xl border border-amber-400/35 bg-amber-400/15 px-4 text-sm font-bold text-amber-200 transition hover:bg-amber-400/25 active:scale-[0.98]"
          >
            <Download className="h-4 w-4" />
            <span>ดาวน์โหลด CSV</span>
          </button>
        </div>

        {/* Full Ranked List */}
        <div className="mt-5 flex-1 space-y-2.5">
          {entries.map((entry) => {
            const expanded = Boolean(expandedIds[entry.candidate_id]);
            const barWidth =
              maxScore > 0
                ? Math.max(4, Math.round((entry.total_score / maxScore) * 100))
                : 0;

            return (
              <div
                key={entry.candidate_id}
                className={`overflow-hidden rounded-2xl border transition ${
                  entry.rank === 1 && entry.total_score > 0
                    ? 'border-amber-400/45 bg-amber-500/10'
                    : 'border-white/10 bg-slate-900/90'
                }`}
              >
                <button
                  type="button"
                  onClick={() =>
                    setExpandedIds((prev) => ({
                      ...prev,
                      [entry.candidate_id]: !prev[entry.candidate_id],
                    }))
                  }
                  className="flex min-h-[72px] w-full flex-col gap-2 p-4 text-left"
                >
                  <div className="flex w-full items-center justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <span
                        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-sm font-black ${
                          entry.rank === 1 && entry.total_score > 0
                            ? 'bg-amber-400 text-slate-950'
                            : entry.rank === 2 && entry.total_score > 0
                              ? 'bg-slate-200 text-slate-900'
                              : entry.rank === 3 && entry.total_score > 0
                                ? 'bg-orange-400 text-slate-950'
                                : 'bg-white/10 text-slate-300'
                        }`}
                      >
                        #{entry.rank}
                      </span>

                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="truncate text-base font-bold text-white">
                            {entry.name}
                          </span>
                          {entry.is_tied && entry.total_score > 0 && (
                            <span className="rounded-full bg-amber-400/20 px-2.5 py-0.5 text-[11px] font-bold text-amber-300">
                              อันดับ {entry.rank} ร่วม
                            </span>
                          )}
                        </div>
                        <span className="text-xs font-medium text-slate-400">
                          {entry.voter_count} คนโหวต
                        </span>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <span className="text-lg font-black text-amber-300">
                        {entry.total_score}
                        <span className="ml-1 text-xs font-semibold text-slate-400">
                          คะแนน
                        </span>
                      </span>
                      {expanded ? (
                        <ChevronUp className="h-4 w-4 text-slate-400" />
                      ) : (
                        <ChevronDown className="h-4 w-4 text-slate-400" />
                      )}
                    </div>
                  </div>

                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                    <div
                      className={`h-full rounded-full ${
                        entry.rank === 1 && entry.total_score > 0
                          ? 'bg-amber-400'
                          : 'bg-sky-400'
                      }`}
                      style={{ width: `${barWidth}%` }}
                    />
                  </div>
                </button>

                {expanded && (
                  <div className="border-t border-white/10 bg-black/25 px-4 py-3">
                    {entry.voters.length === 0 ? (
                      <p className="text-xs text-slate-400">ยังไม่มีผู้โหวต</p>
                    ) : (
                      <ul className="space-y-1.5">
                        {entry.voters.map((v) => (
                          <li
                            key={v.voter_id}
                            className="flex items-center justify-between text-xs"
                          >
                            <span className="font-medium text-slate-200">
                              {v.voter_name}
                            </span>
                            <span className="inline-flex items-center gap-1 font-bold text-amber-300">
                              <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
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

        {/* Bottom Reopen Button for Room Master */}
        <div className="mt-6 pb-4">
          {isRoomMaster ? (
            <button
              id="btn-stage-reopen-voting"
              type="button"
              disabled={busy}
              onClick={onReopenVoting}
              className="flex min-h-[54px] w-full items-center justify-center gap-2 rounded-2xl bg-emerald-500 px-6 text-base font-extrabold text-slate-950 shadow-lg shadow-emerald-500/20 transition hover:bg-emerald-400 active:scale-[0.98] disabled:opacity-60"
            >
              <RotateCcw className="h-5 w-5" />
              <span>{busy ? 'กำลังเปิดโหวตใหม่...' : 'เปิดโหวตใหม่'}</span>
            </button>
          ) : (
            <div className="rounded-2xl border border-white/10 bg-white/5 px-4 py-3.5 text-center text-xs font-semibold text-slate-300">
              {room.has_room_master
                ? 'การประกาศรางวัลเสร็จสิ้นแล้ว — รอผู้ควบคุมห้องเปิดโหวตรอบถัดไป'
                : 'ผู้ควบคุมห้องออกจากห้องแล้ว คุณสามารถบันทึกหรือคัดลอกผลสรุปด้านบนได้'}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
