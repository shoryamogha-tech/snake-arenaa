/** Controls and counters shared by the Offline and Custom screens. */
export function HudStats({ length, kills }: { length: number; kills: number }) {
  return (
    <div className="pointer-events-none absolute bottom-3 right-2 z-20 flex gap-2 sm:bottom-4 sm:left-1/2 sm:right-auto sm:-translate-x-1/2 sm:gap-3">
      {([["📏", length, "LENGTH"], ["💀", kills, "KILLS"]] as const).map(([icon, value, label]) => (
        <div key={label} className="flex items-center gap-2 rounded-2xl bg-[#0d3b1c]/90 px-3 py-2 text-white shadow-lg ring-2 ring-black/30 sm:gap-3 sm:px-5 sm:py-3">
          <span className="text-lg sm:text-2xl">{icon}</span>
          <div>
            <div className="text-base font-black leading-none sm:text-xl">{value}</div>
            <div className="text-[11px] tracking-widest text-white/90 sm:text-[12px]">{label}</div>
          </div>
        </div>
      ))}
    </div>
  );
}

export function BoostButton({ onBoost }: { onBoost: (active: boolean) => void }) {
  return (
    <button
      type="button" className="arena-boost" aria-label="Boost"
      onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); onBoost(true); }}
      onPointerUp={() => onBoost(false)}
      onPointerCancel={() => onBoost(false)}
      onContextMenu={(e) => e.preventDefault()}
    >⚡</button>
  );
}
