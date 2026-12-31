-- =============================================================================
-- VoteMaster — Complete PostgreSQL Schema for Supabase
-- Single-Room Live Peer Voting & Synchronized Award Ceremony
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- -----------------------------------------------------------------------------
-- 1. Core Tables
-- -----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.online_participants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 60),
  normalized_name text NOT NULL UNIQUE,
  -- Stores SHA-256 hash of the client session token so raw tokens are never leaked.
  session_token text NOT NULL,
  joined_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.room_state (
  id int PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  title text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'CLOSED')),
  allow_self_vote boolean NOT NULL DEFAULT false,
  room_master_id uuid NULL REFERENCES public.online_participants(id) ON DELETE SET NULL,
  award_phase text NOT NULL DEFAULT 'IDLE' CHECK (
    award_phase IN ('IDLE', 'COUNTDOWN', 'RANK_3', 'RANK_2', 'RANK_1', 'SUMMARY')
  ),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.votes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  voter_id uuid NOT NULL REFERENCES public.online_participants(id) ON DELETE CASCADE,
  candidate_id uuid NOT NULL REFERENCES public.online_participants(id) ON DELETE CASCADE,
  score int NOT NULL CHECK (score BETWEEN 1 AND 5),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT votes_voter_candidate_unique UNIQUE (voter_id, candidate_id),
  CONSTRAINT votes_voter_score_unique UNIQUE (voter_id, score)
);

CREATE INDEX IF NOT EXISTS idx_online_participants_last_seen
  ON public.online_participants (last_seen_at);

CREATE INDEX IF NOT EXISTS idx_votes_voter_id
  ON public.votes (voter_id);

CREATE INDEX IF NOT EXISTS idx_votes_candidate_id
  ON public.votes (candidate_id);

-- Seed singleton room_state row
INSERT INTO public.room_state (id, title, status, allow_self_vote, room_master_id, award_phase)
VALUES (1, '', 'OPEN', false, NULL, 'IDLE')
ON CONFLICT (id) DO NOTHING;

-- -----------------------------------------------------------------------------
-- 2. Triggers & Business Rule Enforcement
-- -----------------------------------------------------------------------------

-- Enforce voting rules on every INSERT or UPDATE to public.votes
CREATE OR REPLACE FUNCTION public.enforce_vote_rules()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_status text;
  v_allow_self_vote boolean;
  v_existing_count int;
BEGIN
  SELECT status, allow_self_vote
    INTO v_status, v_allow_self_vote
  FROM public.room_state
  WHERE id = 1;

  IF v_status IS DISTINCT FROM 'OPEN' THEN
    RAISE EXCEPTION 'VOTING_CLOSED: ขณะนี้ปิดรับโหวตแล้ว'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_allow_self_vote = false AND NEW.voter_id = NEW.candidate_id THEN
    RAISE EXCEPTION 'SELF_VOTE_DISABLED: ไม่อนุญาตให้โหวตตัวเอง'
      USING ERRCODE = 'P0001';
  END IF;

  IF TG_OP = 'INSERT' THEN
    SELECT count(*)
      INTO v_existing_count
    FROM public.votes
    WHERE voter_id = NEW.voter_id;

    IF v_existing_count >= 3 THEN
      RAISE EXCEPTION 'MAX_PICKS_EXCEEDED: สามารถเลือกโหวตได้สูงสุด 3 คนเท่านั้น'
        USING ERRCODE = 'P0001';
    END IF;
  END IF;

  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_vote_rules ON public.votes;
CREATE TRIGGER trg_enforce_vote_rules
  BEFORE INSERT OR UPDATE ON public.votes
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_vote_rules();

-- Automatically clean up self-votes when allow_self_vote is turned OFF
-- and prevent clients from getting stuck if Room Master disconnects mid-ceremony.
CREATE OR REPLACE FUNCTION public.handle_room_state_updates()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  NEW.updated_at := now();

  IF OLD.allow_self_vote = true AND NEW.allow_self_vote = false THEN
    DELETE FROM public.votes
    WHERE voter_id = candidate_id;
  END IF;

  IF OLD.room_master_id IS NOT NULL AND NEW.room_master_id IS NULL THEN
    IF NEW.award_phase IN ('COUNTDOWN', 'RANK_3', 'RANK_2', 'RANK_1') THEN
      NEW.award_phase := 'SUMMARY';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_handle_room_state_updates ON public.room_state;
CREATE TRIGGER trg_handle_room_state_updates
  BEFORE UPDATE ON public.room_state
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_room_state_updates();

-- Touch room_state.updated_at whenever votes change so Realtime subscribers
-- receive live submission-count updates without exposing vote scores during Blind Mode.
CREATE OR REPLACE FUNCTION public.touch_room_state_on_vote_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.room_state
  SET updated_at = now()
  WHERE id = 1;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_touch_room_state_on_vote_change ON public.votes;
CREATE TRIGGER trg_touch_room_state_on_vote_change
  AFTER INSERT OR UPDATE OR DELETE ON public.votes
  FOR EACH STATEMENT
  EXECUTE FUNCTION public.touch_room_state_on_vote_change();

-- -----------------------------------------------------------------------------
-- 3. RPC Functions
-- -----------------------------------------------------------------------------

-- Atomically replace a voter's ballot (0 to 3 picks) inside one transaction.
CREATE OR REPLACE FUNCTION public.replace_voter_ballot(
  p_voter_id uuid,
  p_picks jsonb
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_status text;
  v_pick jsonb;
  v_candidate_id uuid;
  v_score int;
BEGIN
  SELECT status INTO v_status FROM public.room_state WHERE id = 1;
  IF v_status IS DISTINCT FROM 'OPEN' THEN
    RAISE EXCEPTION 'VOTING_CLOSED: ขณะนี้ปิดรับโหวตแล้ว'
      USING ERRCODE = 'P0001';
  END IF;

  IF p_picks IS NULL OR jsonb_typeof(p_picks) <> 'array' THEN
    RAISE EXCEPTION 'INVALID_BALLOT: รูปแบบโพยโหวตไม่ถูกต้อง'
      USING ERRCODE = 'P0001';
  END IF;

  IF jsonb_array_length(p_picks) > 3 THEN
    RAISE EXCEPTION 'MAX_PICKS_EXCEEDED: สามารถเลือกโหวตได้สูงสุด 3 คนเท่านั้น'
      USING ERRCODE = 'P0001';
  END IF;

  -- Lock voter row to prevent concurrent ballot race conditions
  PERFORM 1 FROM public.online_participants WHERE id = p_voter_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'PARTICIPANT_NOT_FOUND: ไม่พบผู้เข้าร่วมในห้อง'
      USING ERRCODE = 'P0001';
  END IF;

  DELETE FROM public.votes WHERE voter_id = p_voter_id;

  FOR v_pick IN SELECT * FROM jsonb_array_elements(p_picks)
  LOOP
    v_candidate_id := (v_pick ->> 'candidate_id')::uuid;
    v_score := (v_pick ->> 'score')::int;

    INSERT INTO public.votes (voter_id, candidate_id, score)
    VALUES (p_voter_id, v_candidate_id, v_score);
  END LOOP;
END;
$$;

-- Server-side Blind Fairness Leaderboard RPC with Dense Ranking & Ties
CREATE OR REPLACE FUNCTION public.get_leaderboard()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_room public.room_state%ROWTYPE;
  v_online_count int;
  v_submitted_count int;
  v_total_points int;
  v_entries jsonb;
BEGIN
  SELECT * INTO v_room FROM public.room_state WHERE id = 1;

  SELECT count(*)::int INTO v_online_count
  FROM public.online_participants;

  SELECT count(DISTINCT voter_id)::int INTO v_submitted_count
  FROM public.votes;

  -- Blind Fairness Rule:
  -- While status = 'OPEN' AND a Room Master is online, NEVER return scores or rankings.
  IF v_room.status = 'OPEN' AND v_room.room_master_id IS NOT NULL THEN
    RETURN jsonb_build_object(
      'locked', true,
      'online_count', v_online_count,
      'submitted_count', v_submitted_count
    );
  END IF;

  SELECT COALESCE(sum(score), 0)::int INTO v_total_points
  FROM public.votes;

  WITH candidate_scores AS (
    SELECT
      p.id AS candidate_id,
      p.name AS name,
      COALESCE(sum(v.score), 0)::int AS total_score,
      count(v.id)::int AS voter_count,
      COALESCE(
        jsonb_agg(
          jsonb_build_object(
            'voter_id', voter.id,
            'voter_name', voter.name,
            'score', v.score
          )
          ORDER BY v.score DESC, voter.name ASC
        ) FILTER (WHERE v.id IS NOT NULL),
        '[]'::jsonb
      ) AS voters
    FROM public.online_participants p
    LEFT JOIN public.votes v ON v.candidate_id = p.id
    LEFT JOIN public.online_participants voter ON voter.id = v.voter_id
    GROUP BY p.id, p.name
  ),
  ranked AS (
    SELECT
      candidate_id,
      name,
      total_score,
      voter_count,
      voters,
      dense_rank() OVER (ORDER BY total_score DESC)::int AS rank,
      (count(*) OVER (PARTITION BY total_score) > 1) AS is_tied
    FROM candidate_scores
  )
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'candidate_id', candidate_id,
        'name', name,
        'total_score', total_score,
        'voter_count', voter_count,
        'rank', rank,
        'is_tied', is_tied,
        'voters', voters
      )
      ORDER BY rank ASC, name ASC
    ),
    '[]'::jsonb
  )
  INTO v_entries
  FROM ranked;

  RETURN jsonb_build_object(
    'locked', false,
    'online_count', v_online_count,
    'submitted_count', v_submitted_count,
    'total_points', v_total_points,
    'entries', v_entries
  );
END;
$$;

-- Reap disconnected participants whose heartbeat has expired.
-- Deleting from online_participants automatically cascades votes and clears room_master_id.
CREATE OR REPLACE FUNCTION public.cleanup_stale_participants(p_timeout_seconds int DEFAULT 40)
RETURNS int
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_deleted int;
BEGIN
  WITH removed AS (
    DELETE FROM public.online_participants
    WHERE last_seen_at < now() - make_interval(secs => p_timeout_seconds)
    RETURNING id
  )
  SELECT count(*)::int INTO v_deleted FROM removed;

  RETURN v_deleted;
END;
$$;

-- -----------------------------------------------------------------------------
-- 4. Schema & Table Grants + Row Level Security (RLS)
-- -----------------------------------------------------------------------------

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON TABLE public.room_state, public.online_participants, public.votes TO service_role;
GRANT SELECT ON TABLE public.room_state, public.online_participants, public.votes TO anon, authenticated;

ALTER TABLE public.room_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.online_participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.votes ENABLE ROW LEVEL SECURITY;

-- room_state: readable by anon/authenticated for Realtime sync; mutations via service_role only
DROP POLICY IF EXISTS "Allow read room_state" ON public.room_state;
CREATE POLICY "Allow read room_state"
  ON public.room_state
  FOR SELECT
  TO anon, authenticated
  USING (true);

-- online_participants: readable for Realtime sync (session_token column stores SHA-256 hash only)
DROP POLICY IF EXISTS "Allow read online_participants" ON public.online_participants;
CREATE POLICY "Allow read online_participants"
  ON public.online_participants
  FOR SELECT
  TO anon, authenticated
  USING (true);

-- votes: Blind Fairness enforced directly at PostgreSQL RLS layer!
-- Clients using anon key can ONLY read votes when voting is CLOSED or no Room Master is online.
DROP POLICY IF EXISTS "Allow read votes when unlocked" ON public.votes;
CREATE POLICY "Allow read votes when unlocked"
  ON public.votes
  FOR SELECT
  TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.room_state
      WHERE id = 1
        AND (status = 'CLOSED' OR room_master_id IS NULL)
    )
  );

-- Restrict direct client execution of mutating RPCs to service_role
REVOKE ALL ON FUNCTION public.replace_voter_ballot(uuid, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.replace_voter_ballot(uuid, jsonb) TO service_role;

REVOKE ALL ON FUNCTION public.cleanup_stale_participants(int) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cleanup_stale_participants(int) TO service_role;

GRANT EXECUTE ON FUNCTION public.get_leaderboard() TO anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 5. Supabase Realtime Publication Setup
-- -----------------------------------------------------------------------------

ALTER TABLE public.room_state REPLICA IDENTITY FULL;
ALTER TABLE public.online_participants REPLICA IDENTITY FULL;
ALTER TABLE public.votes REPLICA IDENTITY FULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'room_state'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.room_state;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'online_participants'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.online_participants;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'votes'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.votes;
  END IF;
END;
$$;
