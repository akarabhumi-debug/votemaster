export type RoomStatus = 'OPEN' | 'CLOSED';

export type AwardPhase =
  | 'IDLE'
  | 'COUNTDOWN'
  | 'RANK_3'
  | 'RANK_2'
  | 'RANK_1'
  | 'SUMMARY';

export type LoginRole = 'participant' | 'room_master';

export type ActiveTab = 'vote' | 'leaderboard' | 'host';

export interface PublicRoomState {
  title: string;
  status: RoomStatus;
  allow_self_vote: boolean;
  has_room_master: boolean;
  award_phase: AwardPhase;
  updated_at: string;
}

export interface ParticipantItem {
  id: string;
  name: string;
  joined_at: string;
  last_seen_at: string;
  /**
   * Populated ONLY in Room Master's own payload so the Host tab can display
   * "โหวตแล้ว X/3" without ever revealing scores or who they voted for.
   */
  votes_cast_count?: number;
}

export interface VotePick {
  candidate_id: string;
  score: number;
}

export interface DraftVotePick {
  candidate_id: string;
  score: number | null;
}

export interface VoterBreakdown {
  voter_id: string;
  voter_name: string;
  score: number;
}

export interface LeaderboardEntry {
  candidate_id: string;
  name: string;
  total_score: number;
  voter_count: number;
  rank: number;
  is_tied: boolean;
  voters: VoterBreakdown[];
}

export interface LockedLeaderboard {
  locked: true;
  online_count: number;
  submitted_count: number;
}

export interface UnlockedLeaderboard {
  locked: false;
  online_count: number;
  submitted_count: number;
  total_points: number;
  entries: LeaderboardEntry[];
}

export type LeaderboardResponse = LockedLeaderboard | UnlockedLeaderboard;

export interface SessionInfo {
  participantId: string;
  name: string;
  sessionToken: string;
}

export interface RoomSnapshot {
  room: PublicRoomState;
  me: {
    id: string;
    name: string;
    is_room_master: boolean;
  };
  participants: ParticipantItem[];
  my_votes: VotePick[];
  online_count: number;
  submitted_count: number;
  leaderboard: LeaderboardResponse;
  storage_mode: 'supabase' | 'local';
}

export interface ToastMessage {
  id: string;
  message: string;
  type: 'success' | 'error' | 'info';
}
