import crypto from 'crypto';
import { getSupabaseAdminClient, isSupabaseAdminConfigured } from '@/lib/supabase';
import {
  AppError,
  cleanDisplayName,
  generateSessionToken,
  hashSessionToken,
  normalizeDisplayName,
} from '@/lib/security';
import type {
  AwardPhase,
  LeaderboardEntry,
  LeaderboardResponse,
  LoginRole,
  ParticipantItem,
  RoomSnapshot,
  RoomStatus,
  VotePick,
} from '@/types';

const MAX_PICKS = 3;
const DEFAULT_STALE_SECONDS = 45;
const CLEANUP_THROTTLE_MS = 8000;

interface AuthContext {
  participantId: string;
  sessionToken: string;
}

interface JoinInput {
  name: string;
  role: LoginRole;
}

interface JoinResult {
  participantId: string;
  name: string;
  sessionToken: string;
  isRoomMaster: boolean;
}

// =============================================================================
// Local In-Memory Fallback Store (ONLY used when Supabase env vars are unset)
// Mirrors every PostgreSQL constraint, trigger, cascade delete, dense ranking,
// and Blind Fairness rule so local preview works seamlessly before DB setup.
// =============================================================================

interface MemParticipant {
  id: string;
  name: string;
  normalized_name: string;
  session_token: string;
  joined_at: string;
  last_seen_at: string;
}

interface MemVote {
  id: string;
  voter_id: string;
  candidate_id: string;
  score: number;
  updated_at: string;
}

interface MemRoomState {
  id: 1;
  title: string;
  status: RoomStatus;
  allow_self_vote: boolean;
  room_master_id: string | null;
  award_phase: AwardPhase;
  updated_at: string;
}

interface MemDatabase {
  room: MemRoomState;
  participants: Map<string, MemParticipant>;
  votes: MemVote[];
  lastCleanupAt: number;
}

declare global {
  var __voteMasterMemDb: MemDatabase | undefined;
  var __voteMasterLastSupabaseCleanup: number | undefined;
}

function getMemDb(): MemDatabase {
  if (!globalThis.__voteMasterMemDb) {
    globalThis.__voteMasterMemDb = {
      room: {
        id: 1,
        title: '',
        status: 'OPEN',
        allow_self_vote: false,
        room_master_id: null,
        award_phase: 'IDLE',
        updated_at: new Date().toISOString(),
      },
      participants: new Map(),
      votes: [],
      lastCleanupAt: 0,
    };
  }
  return globalThis.__voteMasterMemDb;
}

function memDeleteParticipant(db: MemDatabase, participantId: string): boolean {
  if (!db.participants.has(participantId)) return false;
  db.participants.delete(participantId);
  // Cascade delete ALL votes cast BY them AND ALL votes cast FOR them
  db.votes = db.votes.filter(
    (v) => v.voter_id !== participantId && v.candidate_id !== participantId
  );
  // If Room Master left, clear room_master_id and unlock mid-ceremony stage
  if (db.room.room_master_id === participantId) {
    db.room.room_master_id = null;
    if (
      ['COUNTDOWN', 'RANK_3', 'RANK_2', 'RANK_1'].includes(db.room.award_phase)
    ) {
      db.room.award_phase = 'SUMMARY';
    }
  }
  db.room.updated_at = new Date().toISOString();
  return true;
}

function memCleanupStale(db: MemDatabase, timeoutSeconds: number): number {
  const cutoff = Date.now() - timeoutSeconds * 1000;
  let removed = 0;
  for (const [id, p] of db.participants.entries()) {
    if (new Date(p.last_seen_at).getTime() < cutoff) {
      if (memDeleteParticipant(db, id)) removed++;
    }
  }
  return removed;
}

function memAuthenticate(db: MemDatabase, auth: AuthContext): MemParticipant {
  const p = db.participants.get(auth.participantId);
  if (!p) {
    throw new AppError(
      'เซสชันของคุณสิ้นสุดลงแล้ว กรุณาเข้าห้องใหม่อีกครั้ง',
      401,
      'SESSION_EXPIRED'
    );
  }
  const incomingHash = hashSessionToken(auth.sessionToken);
  if (p.session_token !== incomingHash) {
    throw new AppError('โทเค็นยืนยันตัวตนไม่ถูกต้อง', 401, 'UNAUTHORIZED');
  }
  return p;
}

function memBuildLeaderboard(db: MemDatabase): LeaderboardResponse {
  const onlineCount = db.participants.size;
  const submittedVoters = new Set(db.votes.map((v) => v.voter_id));
  const submittedCount = submittedVoters.size;

  if (db.room.status === 'OPEN' && db.room.room_master_id !== null) {
    return {
      locked: true,
      online_count: onlineCount,
      submitted_count: submittedCount,
    };
  }

  const totalPoints = db.votes.reduce((sum, v) => sum + v.score, 0);
  const raw = Array.from(db.participants.values()).map((candidate) => {
    const candidateVotes = db.votes
      .filter((v) => v.candidate_id === candidate.id)
      .map((v) => ({
        voter_id: v.voter_id,
        voter_name: db.participants.get(v.voter_id)?.name || 'ไม่ระบุชื่อ',
        score: v.score,
      }))
      .sort(
        (a, b) =>
          b.score - a.score || a.voter_name.localeCompare(b.voter_name, 'th')
      );

    const totalScore = candidateVotes.reduce((sum, v) => sum + v.score, 0);
    return {
      candidate_id: candidate.id,
      name: candidate.name,
      total_score: totalScore,
      voter_count: candidateVotes.length,
      voters: candidateVotes,
    };
  });

  raw.sort(
    (a, b) => b.total_score - a.total_score || a.name.localeCompare(b.name, 'th')
  );

  // Dense ranking with tie detection
  const scoreCounts = new Map<number, number>();
  for (const item of raw) {
    scoreCounts.set(
      item.total_score,
      (scoreCounts.get(item.total_score) || 0) + 1
    );
  }

  let currentRank = 0;
  let lastScore: number | null = null;
  const entries: LeaderboardEntry[] = raw.map((item) => {
    if (lastScore === null || item.total_score !== lastScore) {
      currentRank += 1;
      lastScore = item.total_score;
    }
    return {
      ...item,
      rank: currentRank,
      is_tied: (scoreCounts.get(item.total_score) || 0) > 1,
    };
  });

  return {
    locked: false,
    online_count: onlineCount,
    submitted_count: submittedCount,
    total_points: totalPoints,
    entries,
  };
}

// =============================================================================
// Supabase Helper Functions
// =============================================================================

async function maybeCleanupStaleSupabase(
  timeoutSeconds = DEFAULT_STALE_SECONDS,
  force = false
): Promise<void> {
  const now = Date.now();
  if (
    !force &&
    globalThis.__voteMasterLastSupabaseCleanup &&
    now - globalThis.__voteMasterLastSupabaseCleanup < CLEANUP_THROTTLE_MS
  ) {
    return;
  }
  globalThis.__voteMasterLastSupabaseCleanup = now;
  const supabase = getSupabaseAdminClient();
  await supabase.rpc('cleanup_stale_participants', {
    p_timeout_seconds: timeoutSeconds,
  });
}

async function authenticateSupabase(auth: AuthContext): Promise<{
  id: string;
  name: string;
}> {
  const supabase = getSupabaseAdminClient();
  const tokenHash = hashSessionToken(auth.sessionToken);

  const { data, error } = await supabase
    .from('online_participants')
    .select('id, name, session_token')
    .eq('id', auth.participantId)
    .maybeSingle();

  if (error) {
    throw new AppError('ไม่สามารถตรวจสอบเซสชันได้', 500, 'DB_ERROR');
  }

  if (!data) {
    throw new AppError(
      'เซสชันของคุณสิ้นสุดลงแล้ว กรุณาเข้าห้องใหม่อีกครั้ง',
      401,
      'SESSION_EXPIRED'
    );
  }

  if (data.session_token !== tokenHash) {
    throw new AppError('โทเค็นยืนยันตัวตนไม่ถูกต้อง', 401, 'UNAUTHORIZED');
  }

  return { id: data.id, name: data.name };
}

function mapDbError(message: string): AppError {
  if (message.includes('VOTING_CLOSED')) {
    return new AppError('ขณะนี้ปิดรับโหวตแล้ว ไม่สามารถแก้ไขโพยได้', 409, 'VOTING_CLOSED');
  }
  if (message.includes('MAX_PICKS_EXCEEDED')) {
    return new AppError('สามารถเลือกผู้เข้าชิงได้สูงสุด 3 คนเท่านั้น', 400, 'MAX_PICKS_EXCEEDED');
  }
  if (message.includes('SELF_VOTE_DISABLED')) {
    return new AppError('ไม่อนุญาตให้โหวตตัวเองในขณะนี้', 400, 'SELF_VOTE_DISABLED');
  }
  if (message.includes('DUPLICATE_SCORE') || message.includes('votes_voter_score_unique')) {
    return new AppError('ไม่สามารถให้คะแนนเท่ากันในโพยของคุณได้ กรุณาเลือกคะแนนที่ไม่ซ้ำกัน', 400, 'DUPLICATE_SCORE');
  }
  if (message.includes('PARTICIPANT_NOT_FOUND')) {
    return new AppError('เซสชันของคุณสิ้นสุดลงแล้ว กรุณาเข้าห้องใหม่', 401, 'SESSION_EXPIRED');
  }
  return new AppError('ไม่สามารถบันทึกข้อมูลได้ กรุณาลองใหม่อีกครั้ง', 500, 'DB_ERROR');
}

// =============================================================================
// Public Store Operations
// =============================================================================

export async function joinRoom(input: JoinInput): Promise<JoinResult> {
  const cleanedName = cleanDisplayName(input.name);
  const normalized = normalizeDisplayName(cleanedName);

  if (cleanedName.length < 1 || cleanedName.length > 60) {
    throw new AppError('กรุณากรอกชื่อที่แสดงระหว่าง 1–60 ตัวอักษร', 400, 'INVALID_NAME');
  }

  const rawToken = generateSessionToken();
  const tokenHash = hashSessionToken(rawToken);

  if (!isSupabaseAdminConfigured()) {
    const db = getMemDb();
    memCleanupStale(db, DEFAULT_STALE_SECONDS);

    for (const p of db.participants.values()) {
      if (p.normalized_name === normalized) {
        throw new AppError(
          `ชื่อ "${cleanedName}" มีผู้ใช้งานออนไลน์อยู่แล้ว กรุณาใช้ชื่ออื่น`,
          409,
          'DUPLICATE_NAME'
        );
      }
    }

    if (input.role === 'room_master' && db.room.room_master_id !== null) {
      throw new AppError(
        'ขณะนี้มีผู้ควบคุมห้องออนไลน์อยู่แล้ว กรุณาเข้าสู่ระบบในฐานะผู้เข้าร่วมโหวต',
        409,
        'ROOM_MASTER_EXISTS'
      );
    }

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    db.participants.set(id, {
      id,
      name: cleanedName,
      normalized_name: normalized,
      session_token: tokenHash,
      joined_at: now,
      last_seen_at: now,
    });

    if (input.role === 'room_master') {
      db.room.room_master_id = id;
    }
    db.room.updated_at = now;

    return {
      participantId: id,
      name: cleanedName,
      sessionToken: rawToken,
      isRoomMaster: input.role === 'room_master',
    };
  }

  // Supabase path
  await maybeCleanupStaleSupabase(DEFAULT_STALE_SECONDS, true);
  const supabase = getSupabaseAdminClient();

  if (input.role === 'room_master') {
    const { data: roomRow, error: roomErr } = await supabase
      .from('room_state')
      .select('room_master_id')
      .eq('id', 1)
      .single();

    if (roomErr) {
      throw new AppError('ไม่สามารถเชื่อมต่อฐานข้อมูลห้องได้', 500, 'DB_ERROR');
    }
    if (roomRow.room_master_id) {
      throw new AppError(
        'ขณะนี้มีผู้ควบคุมห้องออนไลน์อยู่แล้ว กรุณาเข้าสู่ระบบในฐานะผู้เข้าร่วมโหวต',
        409,
        'ROOM_MASTER_EXISTS'
      );
    }
  }

  const { data: inserted, error: insertErr } = await supabase
    .from('online_participants')
    .insert({
      name: cleanedName,
      normalized_name: normalized,
      session_token: tokenHash,
    })
    .select('id, name')
    .single();

  if (insertErr) {
    if (insertErr.code === '23505') {
      throw new AppError(
        `ชื่อ "${cleanedName}" มีผู้ใช้งานออนไลน์อยู่แล้ว กรุณาใช้ชื่ออื่น`,
        409,
        'DUPLICATE_NAME'
      );
    }
    throw new AppError('ไม่สามารถเข้าห้องได้ กรุณาลองใหม่อีกครั้ง', 500, 'DB_ERROR');
  }

  if (input.role === 'room_master') {
    // Atomically claim room_master_id only if still NULL
    const { data: claimed, error: claimErr } = await supabase
      .from('room_state')
      .update({ room_master_id: inserted.id })
      .eq('id', 1)
      .is('room_master_id', null)
      .select('id')
      .maybeSingle();

    if (claimErr || !claimed) {
      await supabase.from('online_participants').delete().eq('id', inserted.id);
      throw new AppError(
        'ขณะนี้มีผู้ควบคุมห้องออนไลน์อยู่แล้ว กรุณาเข้าสู่ระบบในฐานะผู้เข้าร่วมโหวต',
        409,
        'ROOM_MASTER_EXISTS'
      );
    }
  }

  return {
    participantId: inserted.id,
    name: inserted.name,
    sessionToken: rawToken,
    isRoomMaster: input.role === 'room_master',
  };
}

export async function leaveRoom(auth: AuthContext): Promise<void> {
  if (!isSupabaseAdminConfigured()) {
    const db = getMemDb();
    const p = db.participants.get(auth.participantId);
    if (!p) return;
    if (p.session_token !== hashSessionToken(auth.sessionToken)) {
      throw new AppError('โทเค็นยืนยันตัวตนไม่ถูกต้อง', 401, 'UNAUTHORIZED');
    }
    memDeleteParticipant(db, auth.participantId);
    return;
  }

  const supabase = getSupabaseAdminClient();
  const tokenHash = hashSessionToken(auth.sessionToken);

  // Only delete if both id and hashed session_token match
  await supabase
    .from('online_participants')
    .delete()
    .eq('id', auth.participantId)
    .eq('session_token', tokenHash);
}

export async function heartbeatSession(
  auth: AuthContext,
  forceCleanup = false
): Promise<{ alive: boolean }> {
  if (!isSupabaseAdminConfigured()) {
    const db = getMemDb();
    const now = Date.now();
    if (forceCleanup || now - db.lastCleanupAt > CLEANUP_THROTTLE_MS) {
      db.lastCleanupAt = now;
      memCleanupStale(db, forceCleanup ? 25 : DEFAULT_STALE_SECONDS);
    }
    const p = db.participants.get(auth.participantId);
    if (!p || p.session_token !== hashSessionToken(auth.sessionToken)) {
      return { alive: false };
    }
    p.last_seen_at = new Date().toISOString();
    return { alive: true };
  }

  const supabase = getSupabaseAdminClient();
  const tokenHash = hashSessionToken(auth.sessionToken);

  const { data, error } = await supabase
    .from('online_participants')
    .update({ last_seen_at: new Date().toISOString() })
    .eq('id', auth.participantId)
    .eq('session_token', tokenHash)
    .select('id')
    .maybeSingle();

  if (error || !data) {
    return { alive: false };
  }

  await maybeCleanupStaleSupabase(
    forceCleanup ? 25 : DEFAULT_STALE_SECONDS,
    forceCleanup
  );

  return { alive: true };
}

export async function getRoomSnapshot(auth: AuthContext): Promise<RoomSnapshot> {
  if (!isSupabaseAdminConfigured()) {
    const db = getMemDb();
    const now = Date.now();
    if (now - db.lastCleanupAt > CLEANUP_THROTTLE_MS) {
      db.lastCleanupAt = now;
      memCleanupStale(db, DEFAULT_STALE_SECONDS);
    }

    const me = memAuthenticate(db, auth);
    me.last_seen_at = new Date().toISOString();

    const isRoomMaster = db.room.room_master_id === me.id;
    const voteCountsByVoter = new Map<string, number>();
    for (const v of db.votes) {
      voteCountsByVoter.set(v.voter_id, (voteCountsByVoter.get(v.voter_id) || 0) + 1);
    }

    const participants: ParticipantItem[] = Array.from(db.participants.values())
      .sort((a, b) => a.name.localeCompare(b.name, 'th'))
      .map((p) => ({
        id: p.id,
        name: p.name,
        joined_at: p.joined_at,
        last_seen_at: p.last_seen_at,
        ...(isRoomMaster ? { votes_cast_count: voteCountsByVoter.get(p.id) || 0 } : {}),
      }));

    const myVotes: VotePick[] = db.votes
      .filter((v) => v.voter_id === me.id)
      .map((v) => ({ candidate_id: v.candidate_id, score: v.score }));

    const leaderboard = memBuildLeaderboard(db);

    return {
      room: {
        title: db.room.title,
        status: db.room.status,
        allow_self_vote: db.room.allow_self_vote,
        has_room_master: db.room.room_master_id !== null,
        award_phase: db.room.award_phase,
        updated_at: db.room.updated_at,
      },
      me: {
        id: me.id,
        name: me.name,
        is_room_master: isRoomMaster,
      },
      participants,
      my_votes: myVotes,
      online_count: leaderboard.online_count,
      submitted_count: leaderboard.submitted_count,
      leaderboard,
      storage_mode: 'local',
    };
  }

  // Supabase path
  await maybeCleanupStaleSupabase(DEFAULT_STALE_SECONDS, false);
  const me = await authenticateSupabase(auth);
  const supabase = getSupabaseAdminClient();

  const [roomRes, participantsRes, myVotesRes, leaderboardRes] = await Promise.all([
    supabase
      .from('room_state')
      .select('title, status, allow_self_vote, room_master_id, award_phase, updated_at')
      .eq('id', 1)
      .single(),
    supabase
      .from('online_participants')
      .select('id, name, joined_at, last_seen_at')
      .order('name', { ascending: true }),
    supabase
      .from('votes')
      .select('candidate_id, score')
      .eq('voter_id', me.id),
    supabase.rpc('get_leaderboard'),
  ]);

  if (roomRes.error || participantsRes.error || myVotesRes.error || leaderboardRes.error) {
    throw new AppError('ไม่สามารถโหลดข้อมูลห้องได้', 500, 'DB_ERROR');
  }

  const roomRow = roomRes.data;
  const isRoomMaster = roomRow.room_master_id === me.id;

  // For Room Master Host Tab: show only how many picks each participant submitted (X/3),
  // NEVER candidate IDs or scores during Blind Fairness mode.
  const voteCountsByVoter = new Map<string, number>();
  if (isRoomMaster) {
    const { data: voterRows } = await supabase.from('votes').select('voter_id');
    if (voterRows) {
      for (const row of voterRows) {
        voteCountsByVoter.set(
          row.voter_id,
          (voteCountsByVoter.get(row.voter_id) || 0) + 1
        );
      }
    }
  }

  const participants: ParticipantItem[] = (participantsRes.data || []).map((p) => ({
    id: p.id,
    name: p.name,
    joined_at: p.joined_at,
    last_seen_at: p.last_seen_at,
    ...(isRoomMaster ? { votes_cast_count: voteCountsByVoter.get(p.id) || 0 } : {}),
  }));

  const leaderboard = leaderboardRes.data as LeaderboardResponse;

  return {
    room: {
      title: roomRow.title || '',
      status: roomRow.status as RoomStatus,
      allow_self_vote: Boolean(roomRow.allow_self_vote),
      has_room_master: roomRow.room_master_id !== null,
      award_phase: roomRow.award_phase as AwardPhase,
      updated_at: roomRow.updated_at,
    },
    me: {
      id: me.id,
      name: me.name,
      is_room_master: isRoomMaster,
    },
    participants,
    my_votes: (myVotesRes.data || []).map((v) => ({
      candidate_id: v.candidate_id,
      score: v.score,
    })),
    online_count: leaderboard.online_count,
    submitted_count: leaderboard.submitted_count,
    leaderboard,
    storage_mode: 'supabase',
  };
}

export async function saveBallot(
  auth: AuthContext,
  picks: VotePick[]
): Promise<void> {
  if (!Array.isArray(picks)) {
    throw new AppError('รูปแบบโพยโหวตไม่ถูกต้อง', 400, 'INVALID_BALLOT');
  }
  if (picks.length > MAX_PICKS) {
    throw new AppError('สามารถเลือกผู้เข้าชิงได้สูงสุด 3 คนเท่านั้น', 400, 'MAX_PICKS_EXCEEDED');
  }

  const seen = new Set<string>();
  const usedScores = new Set<number>();
  const sanitized: VotePick[] = [];
  for (const pick of picks) {
    const candidateId = typeof pick.candidate_id === 'string' ? pick.candidate_id.trim() : '';
    const score = Number(pick.score);

    if (!candidateId) {
      throw new AppError('รหัสผู้เข้าชิงไม่ถูกต้อง', 400, 'INVALID_CANDIDATE');
    }
    if (seen.has(candidateId)) {
      throw new AppError('ไม่สามารถเลือกผู้เข้าชิงคนเดิมซ้ำได้', 400, 'DUPLICATE_CANDIDATE');
    }
    if (!Number.isInteger(score) || score < 1 || score > 5) {
      throw new AppError('กรุณาเลือกคะแนนระหว่าง 1 ถึง 5 ดาวให้ครบทุกคน', 400, 'INVALID_SCORE');
    }
    if (usedScores.has(score)) {
      throw new AppError(
        'ไม่สามารถให้คะแนนเท่ากันในโพยของคุณได้ กรุณาเลือกคะแนนที่ไม่ซ้ำกัน',
        400,
        'DUPLICATE_SCORE'
      );
    }

    seen.add(candidateId);
    usedScores.add(score);
    sanitized.push({ candidate_id: candidateId, score });
  }

  if (!isSupabaseAdminConfigured()) {
    const db = getMemDb();
    const me = memAuthenticate(db, auth);
    me.last_seen_at = new Date().toISOString();

    if (db.room.status !== 'OPEN') {
      throw new AppError('ขณะนี้ปิดรับโหวตแล้ว ไม่สามารถแก้ไขโพยได้', 409, 'VOTING_CLOSED');
    }

    for (const pick of sanitized) {
      if (!db.participants.has(pick.candidate_id)) {
        throw new AppError(
          'มีผู้เข้าชิงบางคนออกจากห้องไปแล้ว กรุณาตรวจสอบโพยใหม่อีกครั้ง',
          409,
          'CANDIDATE_OFFLINE'
        );
      }
      if (!db.room.allow_self_vote && pick.candidate_id === me.id) {
        throw new AppError('ไม่อนุญาตให้โหวตตัวเองในขณะนี้', 400, 'SELF_VOTE_DISABLED');
      }
    }

    const now = new Date().toISOString();
    db.votes = db.votes.filter((v) => v.voter_id !== me.id);
    for (const pick of sanitized) {
      db.votes.push({
        id: crypto.randomUUID(),
        voter_id: me.id,
        candidate_id: pick.candidate_id,
        score: pick.score,
        updated_at: now,
      });
    }
    db.room.updated_at = now;
    return;
  }

  const me = await authenticateSupabase(auth);
  const supabase = getSupabaseAdminClient();

  const { error } = await supabase.rpc('replace_voter_ballot', {
    p_voter_id: me.id,
    p_picks: sanitized,
  });

  if (error) {
    if (error.code === '23503') {
      throw new AppError(
        'มีผู้เข้าชิงบางคนออกจากห้องไปแล้ว กรุณาตรวจสอบโพยใหม่อีกครั้ง',
        409,
        'CANDIDATE_OFFLINE'
      );
    }
    throw mapDbError(error.message);
  }
}

async function assertRoomMaster(auth: AuthContext): Promise<void> {
  if (!isSupabaseAdminConfigured()) {
    const db = getMemDb();
    const me = memAuthenticate(db, auth);
    if (db.room.room_master_id !== me.id) {
      throw new AppError('เฉพาะผู้ควบคุมห้องเท่านั้นที่สามารถดำเนินการนี้ได้', 403, 'FORBIDDEN');
    }
    return;
  }

  const me = await authenticateSupabase(auth);
  const supabase = getSupabaseAdminClient();
  const { data, error } = await supabase
    .from('room_state')
    .select('room_master_id')
    .eq('id', 1)
    .single();

  if (error || !data || data.room_master_id !== me.id) {
    throw new AppError('เฉพาะผู้ควบคุมห้องเท่านั้นที่สามารถดำเนินการนี้ได้', 403, 'FORBIDDEN');
  }
}

export async function updateRoomSettings(
  auth: AuthContext,
  settings: { title?: string; allow_self_vote?: boolean }
): Promise<void> {
  await assertRoomMaster(auth);

  const patch: Record<string, unknown> = {};
  if (typeof settings.title === 'string') {
    const trimmed = settings.title.trim();
    if (trimmed.length > 80) {
      throw new AppError('ชื่อห้องต้องไม่เกิน 80 ตัวอักษร', 400, 'INVALID_TITLE');
    }
    patch.title = trimmed;
  }
  if (typeof settings.allow_self_vote === 'boolean') {
    patch.allow_self_vote = settings.allow_self_vote;
  }

  if (Object.keys(patch).length === 0) return;

  if (!isSupabaseAdminConfigured()) {
    const db = getMemDb();
    if (typeof patch.title === 'string') {
      db.room.title = patch.title;
    }
    if (typeof patch.allow_self_vote === 'boolean') {
      const wasAllowed = db.room.allow_self_vote;
      db.room.allow_self_vote = patch.allow_self_vote;
      // Turning OFF allow_self_vote automatically deletes any existing self-votes
      if (wasAllowed && !patch.allow_self_vote) {
        db.votes = db.votes.filter((v) => v.voter_id !== v.candidate_id);
      }
    }
    db.room.updated_at = new Date().toISOString();
    return;
  }

  const supabase = getSupabaseAdminClient();
  const { error } = await supabase.from('room_state').update(patch).eq('id', 1);
  if (error) {
    throw new AppError('ไม่สามารถบันทึกการตั้งค่าห้องได้', 500, 'DB_ERROR');
  }
}

export async function controlAwardCeremony(
  auth: AuthContext,
  action: 'start' | 'advance' | 'reopen',
  targetPhase?: AwardPhase
): Promise<void> {
  await assertRoomMaster(auth);

  const allowedPhases: AwardPhase[] = ['RANK_3', 'RANK_2', 'RANK_1', 'SUMMARY'];

  if (action === 'advance' && (!targetPhase || !allowedPhases.includes(targetPhase))) {
    throw new AppError('ขั้นตอนการประกาศรางวัลไม่ถูกต้อง', 400, 'INVALID_PHASE');
  }

  if (!isSupabaseAdminConfigured()) {
    const db = getMemDb();
    if (action === 'start') {
      db.room.status = 'CLOSED';
      db.room.award_phase = 'COUNTDOWN';
    } else if (action === 'advance' && targetPhase) {
      db.room.status = 'CLOSED';
      db.room.award_phase = targetPhase;
    } else if (action === 'reopen') {
      db.room.status = 'OPEN';
      db.room.award_phase = 'IDLE';
    }
    db.room.updated_at = new Date().toISOString();
    return;
  }

  const supabase = getSupabaseAdminClient();
  let updatePayload: Record<string, unknown>;

  if (action === 'start') {
    updatePayload = { status: 'CLOSED', award_phase: 'COUNTDOWN' };
  } else if (action === 'advance' && targetPhase) {
    updatePayload = { status: 'CLOSED', award_phase: targetPhase };
  } else {
    updatePayload = { status: 'OPEN', award_phase: 'IDLE' };
  }

  const { error } = await supabase
    .from('room_state')
    .update(updatePayload)
    .eq('id', 1);

  if (error) {
    throw new AppError('ไม่สามารถอัปเดตสถานะการประกาศรางวัลได้', 500, 'DB_ERROR');
  }
}
