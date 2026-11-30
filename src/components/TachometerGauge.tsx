import { useEffect, useState } from 'react'

interface TachometerGaugeProps {
  label: string
  sublabel: string
  /** 0..100 utilization percentage */
  percent: number
  active: boolean
  color: string
  redlineColor?: string
  unavailable?: boolean
}

/**
 * Crisp automotive/cypherpunk SVG speedometer gauge for CPU & GPU utilization.
 * Sweeps from -125° (0%) to +125° (100%) with redline zone above 80%.
 */
export function TachometerGauge({
  label,
  sublabel,
  percent,
  active,
  color,
  redlineColor = '#ff2a6d',
  unavailable = false,
}: TachometerGaugeProps) {
  const [jitter, setJitter] = useState(0)

  useEffect(() => {
    if (!active || percent <= 0) {
      setJitter(0)
      return
    }
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    if (reduced) return
    const id = window.setInterval(() => {
      setJitter((Math.random() - 0.5) * 2.6)
    }, 180)
    return () => clearInterval(id)
  }, [active, percent])

  const clamped = unavailable ? 0 : Math.max(0, Math.min(100, percent))
  const displayPct = Math.round(clamped)
  const needlePct = Math.max(0, Math.min(100, clamped + (active && clamped > 0 ? jitter : 0)))

  // Arc geometry: center (90, 92), radius 66, sweep from 145° to 395° (250° total)
  const cx = 90
  const cy = 92
  const r = 64
  const startDeg = 145
  const sweepDeg = 250
  const endDeg = startDeg + sweepDeg

  const polar = (deg: number, radius: number) => {
    const rad = (deg * Math.PI) / 180
    return { x: cx + radius * Math.cos(rad), y: cy + radius * Math.sin(rad) }
  }

  const arcPath = (fromDeg: number, toDeg: number, radius: number) => {
    const p1 = polar(fromDeg, radius)
    const p2 = polar(toDeg, radius)
    const largeArc = toDeg - fromDeg > 180 ? 1 : 0
    return `M ${p1.x.toFixed(1)} ${p1.y.toFixed(1)} A ${radius} ${radius} 0 ${largeArc} 1 ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`
  }

  const redlineStartDeg = startDeg + sweepDeg * 0.8
  const fillEndDeg = startDeg + sweepDeg * (needlePct / 100)
  const needleAngleDeg = startDeg + sweepDeg * (needlePct / 100)
  const needleTip = polar(needleAngleDeg, r - 10)
  const needleTail = polar(needleAngleDeg + 180, 12)

  const inRedline = clamped >= 80 && active
  const activeStroke = inRedline ? redlineColor : color

  // 11 dial tick marks (0, 10, ..., 100)
  const ticks = Array.from({ length: 11 }, (_, i) => {
    const deg = startDeg + (sweepDeg * i) / 10
    const major = i % 2 === 0
    const outer = polar(deg, r + 9)
    const inner = polar(deg, r + (major ? 2 : 5))
    const isRed = i >= 8
    return { outer, inner, major, isRed, i }
  })

  return (
    <div className="cyber-panel relative flex flex-col items-center rounded-2xl px-3 pb-3 pt-2.5">
      <div className="flex w-full items-center justify-between px-1">
        <span
          className="font-mono text-[11px] font-extrabold uppercase tracking-[0.16em]"
          style={{ color: unavailable ? '#475569' : active && clamped > 0 ? activeStroke : '#94a3b8' }}
        >
          {label}
        </span>
        <span className="font-mono text-[10px] font-semibold text-slate-500">{sublabel}</span>
      </div>

      <svg viewBox="0 0 180 142" className="w-full max-w-[190px] overflow-visible" aria-label={`${label} utilization ${displayPct}%`}>
        {/* Dial ticks */}
        {ticks.map((t) => (
          <line
            key={t.i}
            x1={t.inner.x}
            y1={t.inner.y}
            x2={t.outer.x}
            y2={t.outer.y}
            stroke={t.isRed ? 'rgba(255, 42, 109, 0.55)' : 'rgba(148, 163, 184, 0.25)'}
            strokeWidth={t.major ? 2 : 1.2}
            strokeLinecap="round"
          />
        ))}

        {/* Background track */}
        <path
          d={arcPath(startDeg, endDeg, r)}
          fill="none"
          stroke="rgba(255, 255, 255, 0.08)"
          strokeWidth="10"
          strokeLinecap="round"
        />

        {/* Redline zone hint */}
        <path
          d={arcPath(redlineStartDeg, endDeg, r)}
          fill="none"
          stroke="rgba(255, 42, 109, 0.22)"
          strokeWidth="10"
          strokeLinecap="round"
        />

        {/* Active illuminated arc */}
        {needlePct > 0.5 && (
          <path
            d={arcPath(startDeg, fillEndDeg, r)}
            fill="none"
            stroke={activeStroke}
            strokeWidth="10"
            strokeLinecap="round"
            style={{
              filter: `drop-shadow(0 0 7px ${activeStroke})`,
            }}
          />
        )}

        {/* Animated Needle */}
        <line
          x1={needleTail.x}
          y1={needleTail.y}
          x2={needleTip.x}
          y2={needleTip.y}
          stroke={active && clamped > 0 ? '#ffffff' : '#64748b'}
          strokeWidth="3"
          strokeLinecap="round"
          style={{
            transition: 'all 180ms cubic-bezier(0.22, 1, 0.36, 1)',
            filter: active && clamped > 0 ? `drop-shadow(0 0 6px ${activeStroke})` : 'none',
          }}
        />
        <circle
          cx={cx}
          cy={cy}
          r="6.5"
          fill="#0b0e16"
          stroke={active && clamped > 0 ? activeStroke : '#475569'}
          strokeWidth="2.5"
        />

        {/* Crisp center digital readout */}
        <text
          x={cx}
          y={cy + 36}
          textAnchor="middle"
          className="font-mono font-extrabold tabular-nums"
          fill={unavailable ? '#475569' : active && clamped > 0 ? '#ffffff' : '#94a3b8'}
          fontSize="24"
        >
          {unavailable ? 'N/A' : `${displayPct}%`}
        </text>
      </svg>
    </div>
  )
}
