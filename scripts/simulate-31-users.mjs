#!/usr/bin/env node
/**
 * VoteMaster Concurrent Simulation: 30 Users + 1 Room Master (31 total)
 * Tests concurrent joins, stealth RM, concurrent voting (93 votes), Blind Fairness,
 * disconnect cascade & slot refunds, synchronized 5-phase Award Ceremony,
 * Dense Ranking & Ties, and Fallback Normal Mode.
 */

const BASE_URL = process.env.BASE_URL || 'http://127.0.0.1:3000';

const THAI_USER_NAMES = [
  'แพรว', 'นนท์', 'มิ้นท์', 'บีม', 'เฟิร์น',
  'เจมส์', 'พลอย', 'ก้อง', 'น้ำหวาน', 'โอ๊ต',
  'มายด์', 'แบงค์', 'แก้ม', 'ปอนด์', 'เบลล์',
  'นิว', 'ฟ้า', 'อาร์ม', 'จูน', 'พีท',
  'ไบร์ท', 'ปาย', 'ดิว', 'เกรซ', 'ท็อป',
  'หมิว', 'ฟลุ๊ค', 'แจน', 'บอส', 'ปันปัน',
];

const SECRET_VARIANTS = ['SR', 'sr', 'Sr', 'sR'];

function assert(condition, message) {
  if (!condition) {
    throw new Error(`ASSERTION FAILED: ${message}`);
  }
}

function authHeaders(user) {
  return {
    'Content-Type': 'application/json',
    'x-participant-id': user.participantId,
    'x-session-token': user.sessionToken,
  };
}

async function timedFetch(path, options = {}) {
  const started = performance.now();
  const res = await fetch(`${BASE_URL}${path}`, options);
  const elapsedMs = performance.now() - started;
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data, elapsedMs };
}

function summarizeLatency(samples) {
  const sorted = [...samples].sort((a, b) => a - b);
  const avg = sorted.reduce((s, v) => s + v, 0) / sorted.length;
  const p95 = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))];
  return {
    count: sorted.length,
    minMs: Number(sorted[0].toFixed(1)),
    avgMs: Number(avg.toFixed(1)),
    p95Ms: Number(p95.toFixed(1)),
    maxMs: Number(sorted[sorted.length - 1].toFixed(1)),
  };
}

// Deterministic pseudo-random generator so simulation creates realistic spread + ties
function createRng(seed = 2026) {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

async function main() {
  const rng = createRng(20261231);
  const totalStart = performance.now();

  console.log('================================================================');
  console.log('  VoteMaster Simulation: 30 Participants + 1 Room Master (31)');
  console.log(`  Target: ${BASE_URL}`);
  console.log('================================================================\n');

  // ---------------------------------------------------------------------------
  // Phase 1: Concurrent Joins (1 Room Master + 30 Participants)
  // ---------------------------------------------------------------------------
  console.log('[Phase 1] กำลังจำลองการเข้าห้องพร้อมกัน 31 คน (1 Room Master + 30 Users)...');

  const joinPromises = [
    timedFetch('/api/auth/join', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'ต้น',
        secretCode: 'sr',
        role: 'room_master',
        pin: '3333',
      }),
    }),
    ...THAI_USER_NAMES.map((name, idx) =>
      timedFetch('/api/auth/join', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          secretCode: SECRET_VARIANTS[idx % SECRET_VARIANTS.length],
          role: 'participant',
        }),
      })
    ),
  ];

  const joinResults = await Promise.all(joinPromises);
  const joinLatencies = joinResults.map((r) => r.elapsedMs);

  for (const [idx, res] of joinResults.entries()) {
    assert(res.status === 201, `Join #${idx} expected 201, got ${res.status}: ${JSON.stringify(res.data)}`);
  }

  const rm = joinResults[0].data;
  const users = joinResults.slice(1).map((r) => r.data);
  const all31 = [rm, ...users];

  assert(rm.isRoomMaster === true, 'Room Master flag must be true');
  assert(users.every((u) => u.isRoomMaster === false), 'Regular users must not be RM');

  // Guardrail checks: 2nd RM blocked, duplicate name blocked, wrong secret blocked
  const [secondRmRes, dupNameRes, wrongCodeRes] = await Promise.all([
    timedFetch('/api/auth/join', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'แอบอ้าง', secretCode: 'SR', role: 'room_master', pin: '3333' }),
    }),
    timedFetch('/api/auth/join', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: '  แพรว  ', secretCode: 'SR', role: 'participant' }),
    }),
    timedFetch('/api/auth/join', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'คนนอก', secretCode: 'XX', role: 'participant' }),
    }),
  ]);
  assert(secondRmRes.status === 409, `2nd RM should be 409, got ${secondRmRes.status}`);
  assert(dupNameRes.status === 409, `Duplicate name should be 409, got ${dupNameRes.status}`);
  assert(wrongCodeRes.status === 401, `Wrong secret code should be 401, got ${wrongCodeRes.status}`);

  console.log('  ✓ เข้าห้องสำเร็จ 31/31 คน (1 RM + 30 Users)');
  console.log('  ✓ บล็อก Room Master ซ้ำ (409), ชื่อซ้ำ (409), รหัสลับผิด (401)');
  console.log('  ✓ Join Latency:', summarizeLatency(joinLatencies));

  // ---------------------------------------------------------------------------
  // Phase 2: Room Settings & Concurrent Voting (31 voters × 3 picks = 93 votes)
  // ---------------------------------------------------------------------------
  console.log('\n[Phase 2] Room Master ตั้งชื่อห้อง + ทั้ง 31 คนส่งโพยโหวตพร้อมกัน (93 คะแนนโหวต)...');

  const titleRes = await timedFetch('/api/room/settings', {
    method: 'PATCH',
    headers: authHeaders(rm),
    body: JSON.stringify({ title: 'งานประกาศรางวัลขวัญใจทีม 2026' }),
  });
  assert(titleRes.status === 200, 'RM should update room title');

  // Verify regular user cannot change room settings
  const forbiddenSettingsRes = await timedFetch('/api/room/settings', {
    method: 'PATCH',
    headers: authHeaders(users[0]),
    body: JSON.stringify({ title: 'แฮกชื่อห้อง' }),
  });
  assert(forbiddenSettingsRes.status === 403, 'Regular user must get 403 on room settings');

  // Guardrail checks: self-vote blocked, 4 picks blocked, duplicate scores blocked, missing score blocked
  const [selfVoteRes, overQuotaRes, dupScoreRes, nullScoreRes] = await Promise.all([
    timedFetch('/api/votes', {
      method: 'PUT',
      headers: authHeaders(users[0]),
      body: JSON.stringify({ picks: [{ candidate_id: users[0].participantId, score: 5 }] }),
    }),
    timedFetch('/api/votes', {
      method: 'PUT',
      headers: authHeaders(users[1]),
      body: JSON.stringify({
        picks: [
          { candidate_id: rm.participantId, score: 5 },
          { candidate_id: users[0].participantId, score: 4 },
          { candidate_id: users[2].participantId, score: 3 },
          { candidate_id: users[3].participantId, score: 2 },
        ],
      }),
    }),
    timedFetch('/api/votes', {
      method: 'PUT',
      headers: authHeaders(users[2]),
      body: JSON.stringify({
        picks: [
          { candidate_id: rm.participantId, score: 5 },
          { candidate_id: users[0].participantId, score: 5 },
        ],
      }),
    }),
    timedFetch('/api/votes', {
      method: 'PUT',
      headers: authHeaders(users[3]),
      body: JSON.stringify({
        picks: [{ candidate_id: rm.participantId, score: null }],
      }),
    }),
  ]);
  assert(selfVoteRes.status === 400, `Self-vote should be 400, got ${selfVoteRes.status}`);
  assert(overQuotaRes.status === 400, `>3 picks should be 400, got ${overQuotaRes.status}`);
  assert(dupScoreRes.status === 400, `Duplicate score should be 400, got ${dupScoreRes.status}`);
  assert(nullScoreRes.status === 400, `Missing score should be 400, got ${nullScoreRes.status}`);

  // Build weighted realistic ballots (3 picks each, 3 DISTINCT scores from 1..5, no self-vote)
  const favoritesPool = [rm, users[0], users[1], users[2], users[3], users[4], users[5]];
  const ballotsByVoter = new Map();

  for (const voter of all31) {
    const picked = new Set();
    const availableScores = [1, 2, 3, 4, 5];
    const picks = [];

    // Pick 1-2 from favoritesPool + rest from all31 (never self)
    while (picks.length < 3) {
      const useFav = picks.length < 2 && rng() < 0.72;
      const pool = useFav ? favoritesPool : all31;
      const candidate = pool[Math.floor(rng() * pool.length)];
      if (candidate.participantId === voter.participantId) continue;
      if (picked.has(candidate.participantId)) continue;
      picked.add(candidate.participantId);
      const scoreIdx = Math.floor(rng() * availableScores.length);
      const [score] = availableScores.splice(scoreIdx, 1);
      picks.push({ candidate_id: candidate.participantId, score });
    }
    ballotsByVoter.set(voter.participantId, picks);
  }

  const voteResults = await Promise.all(
    all31.map((voter) =>
      timedFetch('/api/votes', {
        method: 'PUT',
        headers: authHeaders(voter),
        body: JSON.stringify({ picks: ballotsByVoter.get(voter.participantId) }),
      })
    )
  );
  const voteLatencies = voteResults.map((r) => r.elapsedMs);

  for (const [idx, res] of voteResults.entries()) {
    assert(res.status === 200, `Vote #${idx} expected 200, got ${res.status}: ${JSON.stringify(res.data)}`);
  }

  console.log('  ✓ บันทึกโพยโหวตพร้อมกันสำเร็จ 31/31 คน (รวม 93 โหวต)');
  console.log('  ✓ บล็อกคะแนนซ้ำ (400), ไม่เลือกคะแนน (400), โหวตตัวเอง (400), เลือกเกิน 3 คน (400), แก้ตั้งค่า (403)');
  console.log('  ✓ Vote Latency:', summarizeLatency(voteLatencies));

  // ---------------------------------------------------------------------------
  // Phase 3: Blind Fairness & Stealth RM Check Across All 31 Clients Concurrently
  // ---------------------------------------------------------------------------
  console.log('\n[Phase 3] ตรวจสอบ Blind Fairness & Stealth Room Master พร้อมกันทั้ง 31 หน้าจอ...');

  const stateResultsOpen = await Promise.all(
    all31.map((u) => timedFetch('/api/room/state', { method: 'GET', headers: authHeaders(u) }))
  );
  const stateLatencies = stateResultsOpen.map((r) => r.elapsedMs);

  for (const [idx, res] of stateResultsOpen.entries()) {
    assert(res.status === 200, `State #${idx} failed with ${res.status}`);
    const snap = res.data;
    assert(snap.room.title === 'งานประกาศรางวัลขวัญใจทีม 2026', 'Room title synced');
    assert(snap.online_count === 31, `Expected 31 online, got ${snap.online_count}`);
    assert(snap.submitted_count === 31, `Expected 31 submitted, got ${snap.submitted_count}`);
    assert(snap.leaderboard.locked === true, `Blind fairness must lock leaderboard for client #${idx}`);
    assert(!('entries' in snap.leaderboard), `Scores leaked to client #${idx}!`);
    assert(!('room_master_id' in snap.room), `room_master_id leaked to client #${idx}!`);

    if (idx === 0) {
      // RM sees votes_cast_count = 3 for every participant
      assert(
        snap.participants.every((p) => p.votes_cast_count === 3),
        'RM should see 3/3 vote count per online participant'
      );
    } else {
      // Regular user never sees votes_cast_count
      assert(
        snap.participants.every((p) => p.votes_cast_count === undefined),
        'Regular users must not see other users vote counts'
      );
    }
  }

  console.log('  ✓ ทั้ง 31 หน้าจอ (รวม Room Master) ถูกล็อกผลโหวต 100% (Blind Fairness)');
  console.log('  ✓ ไม่มี room_master_id หรือสัญลักษณ์ RM หลุดไปยังหน้าจอใด ๆ (Stealth Mode)');
  console.log('  ✓ State Poll Latency (31 concurrent):', summarizeLatency(stateLatencies));

  // ---------------------------------------------------------------------------
  // Phase 4: Mid-Session Disconnect (2 Users Leave) -> Cascade Delete & Slot Refund
  // ---------------------------------------------------------------------------
  console.log('\n[Phase 4] จำลองผู้เข้าร่วม 2 คนออกจากห้องกลางคัน -> ตรวจสอบ Cascade Delete & คืนสิทธิ์โหวต...');

  const leavingUserA = users[users.length - 1]; // explicit leave
  const leavingUserB = users[users.length - 2]; // sendBeacon-style plain text body without headers

  const [leaveResA, leaveResB] = await Promise.all([
    timedFetch('/api/auth/leave', {
      method: 'POST',
      headers: authHeaders(leavingUserA),
      body: JSON.stringify({
        participantId: leavingUserA.participantId,
        sessionToken: leavingUserA.sessionToken,
      }),
    }),
    timedFetch('/api/auth/leave', {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
      body: JSON.stringify({
        participantId: leavingUserB.participantId,
        sessionToken: leavingUserB.sessionToken,
      }),
    }),
  ]);
  assert(leaveResA.status === 200 && leaveResB.status === 200, 'Both disconnects must return 200');

  const departedIds = new Set([leavingUserA.participantId, leavingUserB.participantId]);
  const remainingUsers = users.slice(0, users.length - 2);
  const remaining29 = [rm, ...remainingUsers];

  // Confirm departed users get 401 when polling state
  const deadCheck = await timedFetch('/api/room/state', {
    method: 'GET',
    headers: authHeaders(leavingUserA),
  });
  assert(deadCheck.status === 401, 'Departed user session must immediately expire (401)');

  // Check slot refunds for any remaining user who voted for leavingUserA or leavingUserB
  let refundedVotersCount = 0;
  let totalRefundedSlots = 0;
  const remainingStates = await Promise.all(
    remaining29.map((u) => timedFetch('/api/room/state', { method: 'GET', headers: authHeaders(u) }))
  );

  for (let i = 0; i < remaining29.length; i++) {
    const voter = remaining29[i];
    const snap = remainingStates[i].data;
    assert(snap.online_count === 29, `Expected 29 online after 2 left, got ${snap.online_count}`);
    const originalPicks = ballotsByVoter.get(voter.participantId);
    const expectedRemainingPicks = originalPicks.filter((p) => !departedIds.has(p.candidate_id));
    assert(
      snap.my_votes.length === expectedRemainingPicks.length,
      `Expected ${expectedRemainingPicks.length} votes after cascade for ${voter.name}, got ${snap.my_votes.length}`
    );
    if (expectedRemainingPicks.length < originalPicks.length) {
      refundedVotersCount++;
      totalRefundedSlots += originalPicks.length - expectedRemainingPicks.length;
    }
    ballotsByVoter.set(voter.participantId, expectedRemainingPicks);
  }
  ballotsByVoter.delete(leavingUserA.participantId);
  ballotsByVoter.delete(leavingUserB.participantId);

  console.log(`  ✓ ออกจากห้องสำเร็จ 2 คน (เหลือออนไลน์ 29 คน) — เซสชันเดิมหมดอายุทันที (401)`);
  console.log(`  ✓ ลบคะแนนโหวตที่เกี่ยวข้องอัตโนมัติ และคืนสิทธิ์ให้เพื่อน ${refundedVotersCount} คน (รวม ${totalRefundedSlots} สิทธิ์)`);

  // ---------------------------------------------------------------------------
  // Phase 5: Synchronized Award Ceremony (COUNTDOWN -> RANK_3 -> RANK_2 -> RANK_1 -> SUMMARY)
  // ---------------------------------------------------------------------------
  console.log('\n[Phase 5] Room Master ปิดโหวตและเริ่มเวทีประกาศรางวัลพร้อมกันทุก 29 หน้าจอ...');

  const startRes = await timedFetch('/api/room/ceremony', {
    method: 'POST',
    headers: authHeaders(rm),
    body: JSON.stringify({ action: 'start' }),
  });
  assert(startRes.status === 200, 'RM start ceremony must succeed');

  // Verify voting is locked immediately once CLOSED
  const lateVoteRes = await timedFetch('/api/votes', {
    method: 'PUT',
    headers: authHeaders(remainingUsers[0]),
    body: JSON.stringify({ picks: [] }),
  });
  assert(lateVoteRes.status === 409, `Voting after CLOSED must return 409, got ${lateVoteRes.status}`);

  // Step through each ceremony phase and confirm sync across all 29 clients
  const phases = ['RANK_3', 'RANK_2', 'RANK_1', 'SUMMARY'];
  let finalSnapshot = null;

  for (const phase of phases) {
    const advRes = await timedFetch('/api/room/ceremony', {
      method: 'POST',
      headers: authHeaders(rm),
      body: JSON.stringify({ action: 'advance', targetPhase: phase }),
    });
    assert(advRes.status === 200, `Advance to ${phase} must succeed`);

    const synced = await Promise.all(
      remaining29.map((u) => timedFetch('/api/room/state', { method: 'GET', headers: authHeaders(u) }))
    );
    for (const r of synced) {
      assert(r.data.room.status === 'CLOSED', 'Room must remain CLOSED');
      assert(r.data.room.award_phase === phase, `All 29 clients must sync to ${phase}`);
      assert(r.data.leaderboard.locked === false, 'Leaderboard must be unlocked during ceremony');
    }
    if (phase === 'SUMMARY') {
      finalSnapshot = synced[0].data;
    }
  }

  // Verify mathematical accuracy of Dense Ranking & Ties against ground truth
  const expectedScores = new Map(remaining29.map((u) => [u.participantId, 0]));
  const expectedVoterCounts = new Map(remaining29.map((u) => [u.participantId, 0]));
  let expectedTotalPoints = 0;

  for (const picks of ballotsByVoter.values()) {
    for (const p of picks) {
      expectedScores.set(p.candidate_id, (expectedScores.get(p.candidate_id) || 0) + p.score);
      expectedVoterCounts.set(p.candidate_id, (expectedVoterCounts.get(p.candidate_id) || 0) + 1);
      expectedTotalPoints += p.score;
    }
  }

  const lb = finalSnapshot.leaderboard;
  assert(lb.total_points === expectedTotalPoints, `Total points mismatch: ${lb.total_points} vs ${expectedTotalPoints}`);

  // Verify dense ranking invariant
  let prevRank = 0;
  let prevScore = Infinity;
  for (const entry of lb.entries) {
    assert(
      entry.total_score === expectedScores.get(entry.candidate_id),
      `Score mismatch for ${entry.name}`
    );
    assert(
      entry.voter_count === expectedVoterCounts.get(entry.candidate_id),
      `Voter count mismatch for ${entry.name}`
    );
    if (entry.total_score < prevScore) {
      assert(entry.rank === prevRank + 1, `Dense rank broken at ${entry.name}: ${entry.rank} vs ${prevRank + 1}`);
      prevRank = entry.rank;
      prevScore = entry.total_score;
    } else {
      assert(entry.rank === prevRank, `Tied score must share rank at ${entry.name}`);
    }
  }

  console.log('  ✓ ปิดโหวตแล้วบล็อกการแก้โพยทันที (409 VOTING_CLOSED)');
  console.log('  ✓ ซิงก์เวทีประกาศรางวัลครบทุก 5 เฟส (COUNTDOWN → RANK_3 → RANK_2 → RANK_1 → SUMMARY) ครบทั้ง 29 หน้าจอ');
  console.log(`  ✓ ตรวจสอบความถูกต้องคะแนนรวม (${lb.total_points} คะแนน) และ Dense Ranking ตรง 100%`);

  console.log('\n  🏆 Top 5 ผลสรุปการจำลอง (29 คนออนไลน์):');
  for (const e of lb.entries.filter((x) => x.rank <= 5)) {
    const tie = e.is_tied && e.total_score > 0 ? ` [อันดับ ${e.rank} ร่วม]` : '';
    console.log(`     #${e.rank} ${e.name}${tie} — ${e.total_score} คะแนน (${e.voter_count} คนโหวต)`);
  }

  // ---------------------------------------------------------------------------
  // Phase 6: Reopen Voting + RM Disconnect -> Fallback Normal Mode + Cleanup
  // ---------------------------------------------------------------------------
  console.log('\n[Phase 6] ทดสอบเปิดโหวตใหม่ และจำลอง Room Master ออกจากห้อง -> Fallback Normal Mode...');

  const reopenRes = await timedFetch('/api/room/ceremony', {
    method: 'POST',
    headers: authHeaders(rm),
    body: JSON.stringify({ action: 'reopen' }),
  });
  assert(reopenRes.status === 200, 'Reopen must succeed');

  const afterReopen = await timedFetch('/api/room/state', {
    method: 'GET',
    headers: authHeaders(remainingUsers[0]),
  });
  assert(
    afterReopen.data.room.status === 'OPEN' &&
      afterReopen.data.room.award_phase === 'IDLE' &&
      afterReopen.data.leaderboard.locked === true,
    'After reopen with RM online, status=OPEN, award_phase=IDLE, leaderboard locked again'
  );

  // RM disconnects -> room automatically enters Fallback Normal Mode
  await timedFetch('/api/auth/leave', {
    method: 'POST',
    headers: authHeaders(rm),
    body: JSON.stringify({ participantId: rm.participantId, sessionToken: rm.sessionToken }),
  });

  const fallbackCheck = await timedFetch('/api/room/state', {
    method: 'GET',
    headers: authHeaders(remainingUsers[0]),
  });
  assert(
    fallbackCheck.data.room.has_room_master === false &&
      fallbackCheck.data.leaderboard.locked === false &&
      fallbackCheck.data.online_count === 28,
    'When RM leaves, room must fall back to Normal Mode with unlocked leaderboard and 28 online'
  );

  console.log('  ✓ เปิดโหวตใหม่แล้วระบบล็อก Blind Fairness กลับทันที');
  console.log('  ✓ เมื่อ Room Master ออกจากห้อง ระบบสลับเป็น Normal Mode อัตโนมัติ (เหลือ 28 คน, ดูสรุปอันดับได้ทันที)');

  // Clean up remaining 28 users
  await Promise.all(
    remainingUsers.map((u) =>
      timedFetch('/api/auth/leave', {
        method: 'POST',
        headers: authHeaders(u),
        body: JSON.stringify({ participantId: u.participantId, sessionToken: u.sessionToken }),
      })
    )
  );

  const totalElapsedMs = (performance.now() - totalStart).toFixed(0);
  console.log('\n================================================================');
  console.log(`  ✅ SIMULATION PASSED 100% (ใช้เวลาทั้งหมด ${totalElapsedMs} ms)`);
  console.log('================================================================');
}

main().catch((err) => {
  console.error('\n❌ SIMULATION FAILED:', err);
  process.exit(1);
});
