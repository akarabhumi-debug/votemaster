import type { LeaderboardEntry } from '@/types';

export function buildSummaryText(
  roomTitle: string,
  entries: LeaderboardEntry[]
): string {
  const title = roomTitle.trim() || 'VoteMaster';
  const lines: string[] = [];

  lines.push(`🏆 สรุปผลโหวต ${title}`);
  lines.push('────────────────────');

  if (entries.length === 0) {
    lines.push('ยังไม่มีข้อมูลคะแนนโหวต');
  } else {
    for (const entry of entries) {
      const medal =
        entry.rank === 1 && entry.total_score > 0
          ? '🥇'
          : entry.rank === 2 && entry.total_score > 0
            ? '🥈'
            : entry.rank === 3 && entry.total_score > 0
              ? '🥉'
              : `#${entry.rank}`;
      const tieTag =
        entry.is_tied && entry.total_score > 0
          ? ` (อันดับ ${entry.rank} ร่วม)`
          : '';
      lines.push(
        `${medal} ${entry.name}${tieTag} — ${entry.total_score} คะแนน (${entry.voter_count} คนโหวต)`
      );
    }
  }

  lines.push('────────────────────');
  lines.push('สร้างผลสรุปโดย VoteMaster');

  return lines.join('\n');
}

function escapeCsvCell(value: string | number): string {
  const str = String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Generates UTF-8 with BOM CSV content so Thai characters open cleanly in Microsoft Excel.
 */
export function buildCsvContent(entries: LeaderboardEntry[]): string {
  const header = [
    'อันดับ',
    'สถานะอันดับ',
    'ชื่อผู้เข้าชิง',
    'คะแนนรวม',
    'จำนวนผู้โหวต',
    'รายละเอียดผู้โหวต',
  ];

  const rows = entries.map((entry) => {
    const rankStatus =
      entry.is_tied && entry.total_score > 0
        ? `อันดับ ${entry.rank} ร่วม`
        : `อันดับ ${entry.rank}`;
    const breakdown = entry.voters
      .map((v) => `${v.voter_name} (${v.score}★)`)
      .join(' | ');

    return [
      entry.rank,
      rankStatus,
      entry.name,
      entry.total_score,
      entry.voter_count,
      breakdown || '-',
    ]
      .map(escapeCsvCell)
      .join(',');
  });

  return '\uFEFF' + [header.map(escapeCsvCell).join(','), ...rows].join('\r\n');
}
