'use client';

import Image from 'next/image';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { SlidersHorizontal, Trophy, Vote } from 'lucide-react';
import AwardStageOverlay from '@/components/AwardStageOverlay';
import ExitGuardModal from '@/components/ExitGuardModal';
import HeaderCard from '@/components/HeaderCard';
import HostTab from '@/components/HostTab';
import LeaderboardTab from '@/components/LeaderboardTab';
import LoginGate from '@/components/LoginGate';
import ToastContainer from '@/components/ToastContainer';
import VoteTab from '@/components/VoteTab';
import { unlockAudio } from '@/lib/sound';
import { getSupabaseBrowserClient } from '@/lib/supabase';
import type {
  ActiveTab,
  AwardPhase,
  DraftVotePick,
  RoomSnapshot,
  SessionInfo,
  ToastMessage,
  VotePick,
} from '@/types';

const SESSION_STORAGE_KEY = 'votemaster_session_v1';
const MAX_PICKS = 3;

const emptySubscribe = () => () => {};

function readStoredSession(): SessionInfo | null {
  if (typeof window === 'undefined') return null;
  try {
    const saved = sessionStorage.getItem(SESSION_STORAGE_KEY);
    if (!saved) return null;
    const parsed = JSON.parse(saved) as SessionInfo;
    if (parsed.participantId && parsed.sessionToken && parsed.name) {
      return parsed;
    }
  } catch {
    // Ignore malformed sessionStorage
  }
  return null;
}

function areBallotsEqual(a: DraftVotePick[], b: VotePick[]): boolean {
  if (a.length !== b.length) return false;
  const mapA = new Map(a.map((p) => [p.candidate_id, p.score]));
  for (const item of b) {
    if (mapA.get(item.candidate_id) !== item.score) return false;
  }
  return true;
}

export default function VoteMasterApp() {
  const hydrated = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
  const [session, setSession] = useState<SessionInfo | null>(() =>
    readStoredSession()
  );
  const [snapshot, setSnapshot] = useState<RoomSnapshot | null>(null);
  const [activeTab, setActiveTab] = useState<ActiveTab>('vote');

  const [draftPicks, setDraftPicks] = useState<DraftVotePick[]>([]);
  const [savingBallot, setSavingBallot] = useState(false);
  const [hostBusy, setHostBusy] = useState(false);

  // 3-step anti-accidental exit guard state
  const [exitStep, setExitStep] = useState<0 | 1 | 2 | 3>(0);
  const [leaving, setLeaving] = useState(false);

  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const isDirtyRef = useRef(false);
  const explicitExitRef = useRef(false);
  const sessionRef = useRef<SessionInfo | null>(null);
  const snapshotRef = useRef<RoomSnapshot | null>(null);
  const refreshTimerRef = useRef<number | null>(null);

  useEffect(() => {
    sessionRef.current = session;
  }, [session]);

  useEffect(() => {
    snapshotRef.current = snapshot;
  }, [snapshot]);

  // Pre-unlock Web Audio on first user tap/click so ceremony SFX play reliably on iOS/Android
  useEffect(() => {
    const handleGesture = () => {
      if (unlockAudio()) {
        window.removeEventListener('pointerdown', handleGesture);
        window.removeEventListener('touchstart', handleGesture);
        window.removeEventListener('keydown', handleGesture);
      }
    };
    window.addEventListener('pointerdown', handleGesture, { passive: true });
    window.addEventListener('touchstart', handleGesture, { passive: true });
    window.addEventListener('keydown', handleGesture, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', handleGesture);
      window.removeEventListener('touchstart', handleGesture);
      window.removeEventListener('keydown', handleGesture);
    };
  }, []);

  const notify = useCallback(
    (message: string, type: ToastMessage['type'] = 'info') => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-2), { id, message, type }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 3800);
    },
    []
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const clearLocalSession = useCallback(() => {
    try {
      sessionStorage.removeItem(SESSION_STORAGE_KEY);
    } catch {
      // Ignore storage access errors
    }
    setSession(null);
    setSnapshot(null);
    setDraftPicks([]);
    setActiveTab('vote');
    setExitStep(0);
    isDirtyRef.current = false;
  }, []);

  const authHeaders = useCallback(
    (s: SessionInfo): HeadersInit => ({
      'Content-Type': 'application/json',
      'x-participant-id': s.participantId,
      'x-session-token': s.sessionToken,
    }),
    []
  );

  // Fetch complete server-authoritative room snapshot
  const fetchRoomSnapshot = useCallback(
    async (currentSession?: SessionInfo | null) => {
      const activeSession = currentSession ?? sessionRef.current;
      if (!activeSession) return;

      try {
        const res = await fetch('/api/room/state', {
          method: 'GET',
          headers: authHeaders(activeSession),
          cache: 'no-store',
        });

        if (res.status === 401) {
          clearLocalSession();
          notify('เซสชันของคุณสิ้นสุดลงแล้ว กรุณาเข้าห้องใหม่อีกครั้ง', 'info');
          return;
        }

        if (!res.ok) return;

        const data = (await res.json()) as RoomSnapshot;
        const prevSnapshot = snapshotRef.current;
        setSnapshot(data);

        // Enforce role-based tab visibility automatically
        if (data.room.has_room_master && !data.me.is_room_master) {
          setActiveTab('vote');
        } else if (!data.me.is_room_master) {
          setActiveTab((tab) => (tab === 'host' ? 'vote' : tab));
        }

        // Notify if Room Master disconnected and room entered Normal Mode
        if (
          prevSnapshot &&
          prevSnapshot.room.has_room_master &&
          !data.room.has_room_master
        ) {
          notify(
            'ผู้ควบคุมห้องออกจากห้องแล้ว เปลี่ยนเป็นโหมดปกติ (สามารถดูสรุปอันดับได้)',
            'info'
          );
        }

        // Reconcile draft ballot when participants leave or self-vote is turned off
        const onlineIds = new Set(data.participants.map((p) => p.id));

        setDraftPicks((currentDraft) => {
          if (!isDirtyRef.current) {
            // Keep draft synced with server's saved votes
            return data.my_votes;
          }

          // Filter out departed candidates or disallowed self-vote from unsaved draft
          const filtered = currentDraft.filter((pick) => {
            if (!onlineIds.has(pick.candidate_id)) return false;
            if (!data.room.allow_self_vote && pick.candidate_id === data.me.id) {
              return false;
            }
            return true;
          });

          if (filtered.length < currentDraft.length) {
            notify(
              'มีผู้เข้าชิงออกจากห้องหรือเงื่อนไขโหวตเปลี่ยน ระบบปรับโพยและคืนสิทธิ์ให้คุณแล้ว',
              'info'
            );
          }

          return filtered;
        });

        // Notify if a saved vote was refunded because a candidate disconnected
        if (
          prevSnapshot &&
          !isDirtyRef.current &&
          data.my_votes.length < prevSnapshot.my_votes.length
        ) {
          const prevIds = new Set(prevSnapshot.my_votes.map((v) => v.candidate_id));
          const nowIds = new Set(data.my_votes.map((v) => v.candidate_id));
          const lostBecauseOffline = Array.from(prevIds).some(
            (id) => !nowIds.has(id) && !onlineIds.has(id)
          );
          if (lostBecauseOffline) {
            notify(
              'มีผู้เข้าชิงที่คุณเลือกออกจากห้อง ระบบคืนสิทธิ์โหวตให้คุณแล้ว',
              'info'
            );
          }
        }
      } catch {
        // Ignore transient network hiccups; next realtime/heartbeat tick will recover
      }
    },
    [authHeaders, clearLocalSession, notify]
  );

  const scheduleRefresh = useCallback(() => {
    if (refreshTimerRef.current) {
      window.clearTimeout(refreshTimerRef.current);
    }
    refreshTimerRef.current = window.setTimeout(() => {
      fetchRoomSnapshot();
    }, 120);
  }, [fetchRoomSnapshot]);

  // Initial load + Realtime Postgres Changes + Realtime Presence + Heartbeat
  useEffect(() => {
    if (!session) return;

    explicitExitRef.current = false;
    const initialFetchTimer = window.setTimeout(() => {
      fetchRoomSnapshot(session);
    }, 0);

    // 1. Heartbeat every 12 seconds + visibilitychange refresh
    const sendHeartbeat = async () => {
      const s = sessionRef.current;
      if (!s || explicitExitRef.current) return;
      try {
        const res = await fetch('/api/presence/heartbeat', {
          method: 'POST',
          headers: authHeaders(s),
        });
        if (res.status === 401) {
          clearLocalSession();
          notify('เซสชันของคุณสิ้นสุดลงแล้ว กรุณาเข้าห้องใหม่อีกครั้ง', 'info');
        }
      } catch {
        // Ignore transient offline error
      }
    };

    const heartbeatInterval = window.setInterval(sendHeartbeat, 12000);

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        sendHeartbeat();
        fetchRoomSnapshot();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    // 2. Disconnect beacon on pagehide (tab close / navigation away)
    const onPageHide = () => {
      const s = sessionRef.current;
      if (!s || explicitExitRef.current) return;
      try {
        sessionStorage.removeItem(SESSION_STORAGE_KEY);
      } catch {
        // Ignore
      }
      const payload = JSON.stringify({
        participantId: s.participantId,
        sessionToken: s.sessionToken,
      });
      if (navigator.sendBeacon) {
        navigator.sendBeacon(
          '/api/auth/leave',
          new Blob([payload], { type: 'application/json' })
        );
      } else {
        fetch('/api/auth/leave', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: payload,
          keepalive: true,
        }).catch(() => {});
      }
    };
    window.addEventListener('pagehide', onPageHide);

    // 3. Supabase Realtime (Postgres Changes + Presence) OR local polling fallback
    const supabase = getSupabaseBrowserClient();
    let cleanupRealtime: (() => void) | null = null;
    let pollInterval: number | null = null;

    if (supabase) {
      const channel = supabase.channel('votemaster-room', {
        config: {
          presence: {
            key: session.participantId,
          },
        },
      });

      channel
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'room_state' },
          () => scheduleRefresh()
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'online_participants' },
          () => scheduleRefresh()
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'votes' },
          () => scheduleRefresh()
        )
        .on('presence', { event: 'leave' }, () => {
          const s = sessionRef.current;
          if (!s || explicitExitRef.current) return;
          fetch('/api/presence/sync', {
            method: 'POST',
            headers: authHeaders(s),
          })
            .then(() => scheduleRefresh())
            .catch(() => {});
        })
        .subscribe(async (status) => {
          if (status === 'SUBSCRIBED') {
            await channel.track({
              participant_id: session.participantId,
              online_at: new Date().toISOString(),
            });
          }
        });

      cleanupRealtime = () => {
        supabase.removeChannel(channel);
      };
    } else {
      // Local in-memory preview mode: fast polling keeps multi-tab preview synced
      pollInterval = window.setInterval(() => {
        if (document.visibilityState === 'visible') {
          fetchRoomSnapshot();
        }
      }, 2000);
    }

    return () => {
      window.clearTimeout(initialFetchTimer);
      window.clearInterval(heartbeatInterval);
      if (pollInterval) window.clearInterval(pollInterval);
      if (refreshTimerRef.current) {
        window.clearTimeout(refreshTimerRef.current);
      }
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pagehide', onPageHide);
      if (cleanupRealtime) cleanupRealtime();
    };
  }, [session, authHeaders, clearLocalSession, fetchRoomSnapshot, notify, scheduleRefresh]);

  // 3-Step Mobile Back-Button Guard (window.history.pushState + popstate)
  useEffect(() => {
    if (!session) return;

    window.history.pushState({ voteMasterGuard: true }, '', window.location.href);

    const handlePopState = () => {
      if (explicitExitRef.current) return;
      // Immediately trap navigation back inside the room and open 3-step guard
      window.history.pushState({ voteMasterGuard: true }, '', window.location.href);
      setExitStep((current) => (current === 0 ? 1 : current));
    };

    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
    };
  }, [session]);

  const handleJoined = (newSession: SessionInfo) => {
    try {
      sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(newSession));
    } catch {
      // Ignore storage error
    }
    setSession(newSession);
    notify(`ยินดีต้อนรับคุณ ${newSession.name} เข้าสู่ห้องโหวต`, 'success');
  };

  // Exit guard actions
  const handleRequestExit = () => {
    setExitStep(1);
  };

  const handleStayInRoom = () => {
    setExitStep(0);
  };

  const handleConfirmExitStep = async () => {
    if (exitStep === 1) {
      setExitStep(2);
      return;
    }
    if (exitStep === 2) {
      setExitStep(3);
      return;
    }
    if (exitStep === 3) {
      const s = sessionRef.current;
      explicitExitRef.current = true;
      setLeaving(true);
      try {
        if (s) {
          await fetch('/api/auth/leave', {
            method: 'POST',
            headers: authHeaders(s),
            body: JSON.stringify({
              participantId: s.participantId,
              sessionToken: s.sessionToken,
            }),
          });
        }
      } catch {
        // Proceed with local cleanup even if network fails
      } finally {
        setLeaving(false);
        clearLocalSession();
        notify('ออกจากห้องและรีเซ็ตคะแนนโหวตเรียบร้อยแล้ว', 'info');
      }
    }
  };

  // Ballot editing handlers
  const handleAddPick = (candidateId: string) => {
    if (!snapshot || snapshot.room.status !== 'OPEN') return;
    setDraftPicks((prev) => {
      if (prev.length >= MAX_PICKS) return prev;
      if (prev.some((p) => p.candidate_id === candidateId)) return prev;
      isDirtyRef.current = true;
      return [...prev, { candidate_id: candidateId, score: null }];
    });
  };

  const handleRemovePick = (candidateId: string) => {
    if (!snapshot || snapshot.room.status !== 'OPEN') return;
    setDraftPicks((prev) => {
      const next = prev.filter((p) => p.candidate_id !== candidateId);
      isDirtyRef.current = !areBallotsEqual(next, snapshot.my_votes);
      return next;
    });
  };

  const handleChangeScore = (candidateId: string, score: number) => {
    if (!snapshot || snapshot.room.status !== 'OPEN') return;
    const takenByOther = draftPicks.some(
      (p) => p.candidate_id !== candidateId && p.score === score
    );
    if (takenByOther) {
      notify(
        `คะแนน ${score} ดาวถูกใช้กับคนอื่นในโพยแล้ว กรุณาเลือกคะแนนอื่น`,
        'error'
      );
      return;
    }

    setDraftPicks((prev) => {
      const next = prev.map((p) =>
        p.candidate_id === candidateId ? { ...p, score } : p
      );
      isDirtyRef.current = !areBallotsEqual(next, snapshot.my_votes);
      return next;
    });
  };

  const handleSaveBallot = async () => {
    if (!session || !snapshot) return;

    if (draftPicks.some((p) => p.score === null)) {
      notify('กรุณาเลือกคะแนน 1–5 ดาวให้ครบทุกคนก่อนบันทึก', 'error');
      return;
    }

    const validPicks: VotePick[] = draftPicks.map((p) => ({
      candidate_id: p.candidate_id,
      score: p.score as number,
    }));

    const uniqueScores = new Set(validPicks.map((p) => p.score));
    if (uniqueScores.size !== validPicks.length) {
      notify(
        'ไม่สามารถให้คะแนนเท่ากันในโพยของคุณได้ กรุณาเลือกคะแนนที่ไม่ซ้ำกัน',
        'error'
      );
      return;
    }

    setSavingBallot(true);
    try {
      const res = await fetch('/api/votes', {
        method: 'PUT',
        headers: authHeaders(session),
        body: JSON.stringify({ picks: validPicks }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        notify(data.error || 'ไม่สามารถบันทึกโพยโหวตได้', 'error');
        await fetchRoomSnapshot();
        return;
      }

      isDirtyRef.current = false;
      notify(
        validPicks.length === 0
          ? 'ล้างโพยโหวตของคุณเรียบร้อยแล้ว'
          : `บันทึกโพยโหวต (${validPicks.length}/3 คน) เรียบร้อยแล้ว`,
        'success'
      );
      await fetchRoomSnapshot();
    } catch {
      notify('ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้ กรุณาลองใหม่', 'error');
    } finally {
      setSavingBallot(false);
    }
  };

  // Room Master Actions
  const handleUpdateTitle = async (title: string) => {
    if (!session) return;
    setHostBusy(true);
    try {
      const res = await fetch('/api/room/settings', {
        method: 'PATCH',
        headers: authHeaders(session),
        body: JSON.stringify({ title }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        notify(data.error || 'ไม่สามารถบันทึกชื่อห้องได้', 'error');
        return;
      }
      notify(
        title ? `เปลี่ยนชื่อห้องเป็น "${title}" แล้ว` : 'ล้างชื่อห้องกลับเป็นค่าเริ่มต้นแล้ว',
        'success'
      );
      await fetchRoomSnapshot();
    } finally {
      setHostBusy(false);
    }
  };

  const handleToggleSelfVote = async (allow: boolean) => {
    if (!session) return;
    setHostBusy(true);
    try {
      const res = await fetch('/api/room/settings', {
        method: 'PATCH',
        headers: authHeaders(session),
        body: JSON.stringify({ allow_self_vote: allow }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        notify(data.error || 'ไม่สามารถเปลี่ยนการตั้งค่าโหวตตัวเองได้', 'error');
        return;
      }
      notify(
        allow
          ? 'เปิดอนุญาตให้โหวตตัวเองแล้ว'
          : 'ปิดการโหวตตัวเองแล้ว (ลบคะแนนโหวตตัวเองที่มีอยู่อัตโนมัติ)',
        'info'
      );
      await fetchRoomSnapshot();
    } finally {
      setHostBusy(false);
    }
  };

  const handleStartCeremony = async () => {
    if (!session) return;
    setHostBusy(true);
    try {
      const res = await fetch('/api/room/ceremony', {
        method: 'POST',
        headers: authHeaders(session),
        body: JSON.stringify({ action: 'start' }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        notify(data.error || 'ไม่สามารถเริ่มประกาศรางวัลได้', 'error');
        return;
      }
      await fetchRoomSnapshot();
    } finally {
      setHostBusy(false);
    }
  };

  const handleAdvancePhase = useCallback(
    async (nextPhase: AwardPhase) => {
      const s = sessionRef.current;
      if (!s) return;
      setHostBusy(true);
      try {
        const res = await fetch('/api/room/ceremony', {
          method: 'POST',
          headers: authHeaders(s),
          body: JSON.stringify({ action: 'advance', targetPhase: nextPhase }),
        });
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          notify(data.error || 'ไม่สามารถเปลี่ยนขั้นตอนการประกาศรางวัลได้', 'error');
          return;
        }
        await fetchRoomSnapshot();
      } finally {
        setHostBusy(false);
      }
    },
    [authHeaders, fetchRoomSnapshot, notify]
  );

  const handleReopenVoting = async () => {
    if (!session) return;
    setHostBusy(true);
    try {
      const res = await fetch('/api/room/ceremony', {
        method: 'POST',
        headers: authHeaders(session),
        body: JSON.stringify({ action: 'reopen' }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        notify(data.error || 'ไม่สามารถเปิดโหวตใหม่ได้', 'error');
        return;
      }
      notify('เปิดรับโหวตรอบใหม่เรียบร้อยแล้ว', 'success');
      await fetchRoomSnapshot();
    } finally {
      setHostBusy(false);
    }
  };

  const hasUnsavedChanges = useMemo(() => {
    if (!snapshot) return false;
    return !areBallotsEqual(draftPicks, snapshot.my_votes);
  }, [draftPicks, snapshot]);

  // Visible tabs strictly follow Role-Based Visibility & Fallback Mode rules
  const visibleTabs = useMemo(() => {
    if (!snapshot) return [] as Array<{ id: ActiveTab; label: string }>;
    if (snapshot.me.is_room_master) {
      return [
        { id: 'vote' as const, label: 'โหวต' },
        { id: 'leaderboard' as const, label: 'สรุปอันดับ' },
        { id: 'host' as const, label: 'จัดการห้อง' },
      ];
    }
    if (snapshot.room.has_room_master) {
      // Room Master is online -> Regular users ONLY see Vote tab
      return [{ id: 'vote' as const, label: 'โหวต' }];
    }
    // Fallback Normal Mode (No Room Master online) -> Vote + Leaderboard
    return [
      { id: 'vote' as const, label: 'โหวต' },
      { id: 'leaderboard' as const, label: 'สรุปอันดับ' },
    ];
  }, [snapshot]);

  if (!hydrated) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-3 bg-slate-50">
        <Image
          src="/app-icon.png"
          alt="VoteMaster"
          width={64}
          height={64}
          priority
          className="h-16 w-16 animate-pulse drop-shadow-md"
        />
      </div>
    );
  }

  if (!session) {
    return (
      <>
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
        <LoginGate onJoined={handleJoined} />
      </>
    );
  }

  if (!snapshot) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-3 bg-slate-50 px-4">
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
        <Image
          src="/app-icon.png"
          alt="VoteMaster"
          width={64}
          height={64}
          priority
          className="h-16 w-16 animate-pulse drop-shadow-md"
        />
        <p className="text-sm font-semibold text-slate-600">
          กำลังเชื่อมต่อห้องโหวตแบบเรียลไทม์...
        </p>
      </div>
    );
  }

  return (
    <div className="min-h-dvh bg-slate-50 pb-10">
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />

      <main className="mx-auto w-full max-w-lg space-y-4 px-4 pt-4">
        {/* Indigo-to-Purple Gradient Header Card */}
        <HeaderCard
          room={snapshot.room}
          myName={snapshot.me.name}
          onlineCount={snapshot.online_count}
          onRequestExit={handleRequestExit}
        />

        {/* Role-Based Navigation Tabs (Hidden when only 1 tab is available for regular users under RM) */}
        {visibleTabs.length > 1 && (
          <nav
            aria-label="เมนูหลัก"
            className={`grid gap-1.5 rounded-2xl border border-slate-200/80 bg-white p-1.5 shadow-xs ${
              visibleTabs.length === 3 ? 'grid-cols-3' : 'grid-cols-2'
            }`}
          >
            {visibleTabs.map((tab) => {
              const isActive = activeTab === tab.id;
              const Icon =
                tab.id === 'vote'
                  ? Vote
                  : tab.id === 'leaderboard'
                    ? Trophy
                    : SlidersHorizontal;
              return (
                <button
                  key={tab.id}
                  id={`nav-tab-${tab.id}`}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-3 text-sm font-bold transition ${
                    isActive
                      ? 'bg-indigo-600 text-white shadow-sm'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="truncate">{tab.label}</span>
                </button>
              );
            })}
          </nav>
        )}

        {/* Active Tab View */}
        {activeTab === 'vote' && (
          <VoteTab
            room={snapshot.room}
            myId={snapshot.me.id}
            participants={snapshot.participants}
            draftPicks={draftPicks}
            hasUnsavedChanges={hasUnsavedChanges}
            hasSavedVotes={snapshot.my_votes.length > 0}
            saving={savingBallot}
            onAddPick={handleAddPick}
            onRemovePick={handleRemovePick}
            onChangeScore={handleChangeScore}
            onSaveBallot={handleSaveBallot}
          />
        )}

        {activeTab === 'leaderboard' &&
          (snapshot.me.is_room_master || !snapshot.room.has_room_master) && (
            <LeaderboardTab
              room={snapshot.room}
              leaderboard={snapshot.leaderboard}
              onNotify={notify}
            />
          )}

        {activeTab === 'host' && snapshot.me.is_room_master && (
          <HostTab
            room={snapshot.room}
            participants={snapshot.participants}
            onlineCount={snapshot.online_count}
            submittedCount={snapshot.submitted_count}
            leaderboard={snapshot.leaderboard}
            busy={hostBusy}
            onUpdateTitle={handleUpdateTitle}
            onToggleSelfVote={handleToggleSelfVote}
            onStartCeremony={handleStartCeremony}
            onReopenVoting={handleReopenVoting}
          />
        )}
      </main>

      {/* Synchronized Full-Screen Award Ceremony Stage */}
      <AwardStageOverlay
        room={snapshot.room}
        isRoomMaster={snapshot.me.is_room_master}
        leaderboard={snapshot.leaderboard}
        busy={hostBusy}
        onAdvancePhase={handleAdvancePhase}
        onReopenVoting={handleReopenVoting}
        onNotify={notify}
      />

      {/* 3-Step Anti-Accidental Exit Guard Modal */}
      <ExitGuardModal
        step={exitStep}
        leaving={leaving}
        onStay={handleStayInRoom}
        onConfirmStep={handleConfirmExitStep}
      />
    </div>
  );
}
