'use client';

import Image from 'next/image';
import { LogOut, Radio, User } from 'lucide-react';
import type { PublicRoomState } from '@/types';

interface HeaderCardProps {
  room: PublicRoomState;
  myName: string;
  onlineCount: number;
  onRequestExit: () => void;
}

export default function HeaderCard({
  room,
  myName,
  onlineCount,
  onRequestExit,
}: HeaderCardProps) {
  const displayTitle = room.title.trim() || 'VoteMaster';
  const isOpen = room.status === 'OPEN';

  return (
    <header className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-indigo-600 via-indigo-600 to-purple-700 p-5 text-white shadow-xl shadow-indigo-600/20">
      {/* Subtle decorative radial light */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-12 -top-12 h-40 w-40 rounded-full bg-white/10 blur-2xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-10 left-10 h-28 w-28 rounded-full bg-purple-400/20 blur-2xl"
      />

      <div className="relative z-10 flex flex-col gap-4">
        {/* Top Row: App Icon + Title + Exit Button */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 flex-1 items-start gap-3">
            <Image
              src="/app-icon.png"
              alt="VoteMaster"
              width={48}
              height={48}
              priority
              className="mt-0.5 h-12 w-12 shrink-0 drop-shadow-md"
            />
            <div className="min-w-0 flex-1">
              <h1 className="truncate text-xl font-extrabold tracking-tight text-white sm:text-2xl">
                {displayTitle}
              </h1>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold text-white backdrop-blur-xs">
                  <span className="h-2 w-2 rounded-full bg-emerald-400" />
                  ออนไลน์ {onlineCount} คน
                </span>

                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${
                    isOpen
                      ? 'bg-emerald-400/20 text-emerald-100 ring-1 ring-emerald-300/40'
                      : 'bg-amber-400/20 text-amber-100 ring-1 ring-amber-300/40'
                  }`}
                >
                  <Radio className="h-3.5 w-3.5" />
                  {isOpen ? 'เปิดโหวตอยู่' : 'ปิดโหวตแล้ว'}
                </span>
              </div>
            </div>
          </div>

          <button
            id="btn-header-exit"
            type="button"
            onClick={onRequestExit}
            className="flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-2xl bg-white/15 px-3.5 text-xs font-bold text-white ring-1 ring-white/25 backdrop-blur-xs transition hover:bg-white/25 active:scale-[0.97]"
          >
            <LogOut className="h-4 w-4" />
            <span>ออกจากห้อง</span>
          </button>
        </div>

        {/* Bottom Row: Current user name (STRICT: ZERO RM badge/crown/indicator) */}
        <div className="flex items-center justify-between border-t border-white/15 pt-3 text-sm">
          <div className="flex min-w-0 items-center gap-2">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white/20 text-white">
              <User className="h-4 w-4" />
            </span>
            <span className="truncate font-semibold text-white/95">
              {myName}
            </span>
          </div>
          <span className="shrink-0 text-xs font-medium text-indigo-100/90">
            เชื่อมต่อแบบเรียลไทม์
          </span>
        </div>
      </div>
    </header>
  );
}
