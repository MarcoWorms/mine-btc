import { HelpCircle, RotateCcw, Trophy } from 'lucide-react'

interface PositionMatrixProps {
  /** Counts for positions 1..targetZeros (index = zero count) */
  positionCounts: number[]
  targetZeros: number
  bestZeros: number
  flashingPositions: Set<number>
  onReset: () => void
  onOpenWhyZeros: () => void
  rpgPopups: Array<{ id: number; delta: number; newZeros: number; targetZeros: number }>
}

function formatCompactCount(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return '—'
  if (n >= 1e9) return `${(n / 1e9).toFixed(1)}B`
  if (n >= 1e6) return `${(n / 1e6).toFixed(1)}M`
  if (n >= 1e4) return `${(n / 1e3).toFixed(0)}K`
  if (n >= 1e3) return `${(n / 1e3).toFixed(1)}K`
  return String(Math.floor(n))
}

function getSlotPalette(pos: number, target: number): {
  accent: string
  glow: string
  bg: string
  border: string
} {
  if (pos === target) {
    return {
      accent: '#ffe066',
      glow: 'rgba(255, 224, 102, 0.55)',
      bg: 'rgba(255, 184, 0, 0.14)',
      border: 'rgba(255, 212, 59, 0.55)',
    }
  }
  if (pos >= 8) {
    return {
      accent: '#ffb800',
      glow: 'rgba(255, 184, 0, 0.5)',
      bg: 'rgba(255, 184, 0, 0.14)',
      border: 'rgba(255, 184, 0, 0.6)',
    }
  }
  if (pos >= 6) {
    return {
      accent: '#ff2a85',
      glow: 'rgba(255, 42, 133, 0.45)',
      bg: 'rgba(255, 42, 133, 0.12)',
      border: 'rgba(255, 42, 133, 0.55)',
    }
  }
  if (pos >= 4) {
    return {
      accent: '#00e5ff',
      glow: 'rgba(0, 229, 255, 0.35)',
      bg: 'rgba(0, 229, 255, 0.10)',
      border: 'rgba(0, 229, 255, 0.45)',
    }
  }
  return {
    accent: '#22ff88',
    glow: 'rgba(34, 255, 136, 0.3)',
    bg: 'rgba(34, 255, 136, 0.08)',
    border: 'rgba(34, 255, 136, 0.38)',
  }
}

/**
 * Displays live ticket hits at EVERY single zero-match position (1 through 20 = JACKPOT).
 */
export function PositionMatrix({
  positionCounts,
  targetZeros,
  bestZeros,
  flashingPositions,
  onReset,
  onOpenWhyZeros,
  rpgPopups,
}: PositionMatrixProps) {
  return (
    <section className="cyber-panel relative rounded-2xl p-4 sm:p-5">
      {/* RPG Floating "+1 ZERO!" Callout */}
      <div
        className="pointer-events-none absolute -top-5 inset-x-0 z-20 flex flex-col items-center"
        aria-live="polite"
      >
        {rpgPopups.map((pop) => (
          <div
            key={pop.id}
            className="animate-rpg-pop flex items-center gap-2 rounded-full border border-[#ffe066] bg-[#0b0e16] px-4 py-1 text-[#ffe066] shadow-[0_0_26px_rgba(255,184,0,0.7)]"
          >
            <span className="font-mono text-sm font-black">
              +{pop.delta} {pop.delta === 1 ? 'POS' : 'POS'}!
            </span>
            <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-white">
              NEW BEST #{pop.newZeros} / {pop.targetZeros}
            </span>
          </div>
        ))}
      </div>

      {/* Crisp Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Trophy className="h-3.5 w-3.5 text-[#ffb800]" />
          <span className="font-mono text-[11px] font-extrabold uppercase tracking-[0.16em] text-slate-200">
            Tickets by Match Position
          </span>
          <button
            type="button"
            onClick={onOpenWhyZeros}
            className="inline-flex items-center gap-1 rounded-md border border-[#ffb800]/35 bg-[#ffb800]/10 px-2 py-0.5 font-mono text-[10px] font-bold text-[#ffe066] transition hover:border-[#ffb800]/75 hover:bg-[#ffb800]/20"
          >
            <HelpCircle className="h-3 w-3" />
            Why {targetZeros} zeros?
          </button>
        </div>
        <div className="flex items-center gap-2">
          <span className="font-mono text-xs font-extrabold text-[#ffb800] tabular-nums">
            BEST {bestZeros}/{targetZeros}
          </span>
          {bestZeros > 0 && (
            <button
              type="button"
              onClick={onReset}
              className="flex h-7 w-7 items-center justify-center rounded-lg border border-white/10 bg-white/[0.03] text-slate-400 transition hover:border-white/25 hover:text-white"
              title="Reset ticket counters"
              aria-label="Reset ticket counters"
            >
              <RotateCcw className="h-3 w-3" />
            </button>
          )}
        </div>
      </div>

      {/* 20-Position Neon Grid: 5x4 on mobile, 10x2 on desktop */}
      <div className="mt-3 grid grid-cols-5 gap-1.5 sm:grid-cols-10">
        {Array.from({ length: targetZeros }, (_, idx) => {
          const pos = idx + 1
          const count = positionCounts[pos] ?? 0
          const hasHits = count > 0
          const isBest = pos === bestZeros && bestZeros > 0
          const isWinSlot = pos === targetZeros
          const isFlashing = flashingPositions.has(pos)
          const pal = getSlotPalette(pos, targetZeros)

          return (
            <div
              key={pos}
              style={{
                backgroundColor: hasHits || isWinSlot ? pal.bg : 'rgba(10, 13, 21, 0.7)',
                borderColor: isBest
                  ? '#ffe066'
                  : isFlashing
                    ? '#ffffff'
                    : hasHits || isWinSlot
                      ? pal.border
                      : 'rgba(255, 255, 255, 0.07)',
                boxShadow: isFlashing
                  ? `0 0 18px ${pal.glow}`
                  : isBest
                    ? `0 0 14px rgba(255, 184, 0, 0.45)`
                    : 'none',
              }}
              className={`relative flex flex-col items-center justify-between rounded-xl border px-1 py-2 transition-all duration-200 ${
                isFlashing ? 'scale-[1.06]' : ''
              }`}
            >
              <span
                className="font-mono text-[10px] font-extrabold leading-none"
                style={{
                  color: isWinSlot
                    ? '#ffe066'
                    : hasHits
                      ? pal.accent
                      : '#475569',
                }}
              >
                {isWinSlot ? '20★' : `#${pos}`}
              </span>

              <span
                className={`mt-1.5 font-mono text-[11px] font-extrabold leading-none tabular-nums ${
                  hasHits ? 'text-white' : isWinSlot ? 'text-[#ffe066]/70' : 'text-slate-600'
                }`}
              >
                {isWinSlot && !hasHits ? 'WIN' : formatCompactCount(count)}
              </span>
            </div>
          )
        })}
      </div>
    </section>
  )
}
