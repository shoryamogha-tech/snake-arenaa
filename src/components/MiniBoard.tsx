export type BoardRow = { key: string; rank: number; name: string; level: number; score: number; you: boolean; extra?: string };

/** The compact in-match leaderboard used by every mode. */
export function MiniBoard({ title, note, rows }: { title: string; note?: string; rows: BoardRow[] }) {
  return (
    <div className="mini-board">
      <div className="mini-board-head"><span>{title}</span>{note && <span>{note}</span>}</div>
      {rows.map((row) => (
        <div key={row.key} className={row.you ? "mini-board-row you" : "mini-board-row"}>
          <span>{row.rank}</span>
          <span className="mini-board-name">Lv. {row.level} {row.name}</span>
          <span>{Math.floor(row.score)}{row.extra}</span>
        </div>
      ))}
    </div>
  );
}

/** Ranks by score and keeps your own row visible below the top five. */
export function topRows(players: Omit<BoardRow, "rank">[]): BoardRow[] {
  const ranked = [...players].sort((a, b) => b.score - a.score).map((row, i) => ({ ...row, rank: i + 1 }));
  const top = ranked.slice(0, 5), you = ranked.find((row) => row.you);
  return you && you.rank > 5 ? [...top, you] : top;
}
