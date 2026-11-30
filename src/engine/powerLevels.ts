import type { MiningConfig } from './miningManager'
import type { GpuIntensity } from './webgpuMiner'

export type PowerTierId = 'chill' | 'fast' | 'turbo' | 'max'

export interface PowerTier {
  id: PowerTierId
  label: string
  percent: number
  neonHex: string
  glowRgba: string
  activeBtnClass: string
}

export const POWER_TIERS: PowerTier[] = [
  {
    id: 'chill',
    label: 'Chill',
    percent: 20,
    neonHex: '#22ff88',
    glowRgba: 'rgba(34, 255, 136, 0.4)',
    activeBtnClass:
      'border-[#22ff88] bg-[#22ff88]/15 text-[#22ff88] shadow-[0_0_16px_rgba(34,255,136,0.28)]',
  },
  {
    id: 'fast',
    label: 'Fast',
    percent: 50,
    neonHex: '#00e5ff',
    glowRgba: 'rgba(0, 229, 255, 0.4)',
    activeBtnClass:
      'border-[#00e5ff] bg-[#00e5ff]/15 text-[#00e5ff] shadow-[0_0_16px_rgba(0,229,255,0.28)]',
  },
  {
    id: 'turbo',
    label: 'Turbo',
    percent: 78,
    neonHex: '#ff2a85',
    glowRgba: 'rgba(255, 42, 133, 0.45)',
    activeBtnClass:
      'border-[#ff2a85] bg-[#ff2a85]/18 text-[#ff5ca4] shadow-[0_0_18px_rgba(255,42,133,0.32)]',
  },
  {
    id: 'max',
    label: 'Max',
    percent: 100,
    neonHex: '#ffb800',
    glowRgba: 'rgba(255, 184, 0, 0.5)',
    activeBtnClass:
      'border-[#ffb800] bg-[#ffb800]/20 text-[#ffe066] shadow-[0_0_20px_rgba(255,184,0,0.38)]',
  },
]

export function getTierForPercent(percent: number): PowerTier {
  if (percent <= 30) return POWER_TIERS[0]
  if (percent <= 62) return POWER_TIERS[1]
  if (percent <= 88) return POWER_TIERS[2]
  return POWER_TIERS[3]
}

export function percentToMiningConfig(
  percent: number,
  maxCpuThreads: number,
  gpuSupported: boolean,
): MiningConfig {
  const clamped = Math.max(10, Math.min(100, Math.round(percent)))
  const cpuThreads = Math.max(1, Math.round((clamped / 100) * maxCpuThreads))
  const cpuThrottleMs = clamped <= 25 ? 16 : clamped <= 35 ? 6 : 0

  let gpuIntensity: GpuIntensity = 'off'
  if (gpuSupported) {
    if (clamped <= 25) gpuIntensity = 'off'
    else if (clamped <= 45) gpuIntensity = 'low'
    else if (clamped <= 68) gpuIntensity = 'medium'
    else if (clamped <= 88) gpuIntensity = 'high'
    else gpuIntensity = 'max'
  }

  return {
    cpuThreads,
    cpuThrottleMs,
    gpuIntensity,
    keepAwake: true,
  }
}

/**
 * Returns real target utilization percentages (0..100) for CPU & GPU tachometer gauges.
 */
export function getTargetUtilization(
  percent: number,
  maxCpuThreads: number,
  gpuSupported: boolean,
): { cpuPct: number; gpuPct: number; cpuThreads: number; gpuIntensity: GpuIntensity } {
  const cfg = percentToMiningConfig(percent, maxCpuThreads, gpuSupported)
  const dutyFactor = cfg.cpuThrottleMs > 10 ? 0.45 : cfg.cpuThrottleMs > 0 ? 0.75 : 1
  const cpuPct = Math.round((cfg.cpuThreads / Math.max(1, maxCpuThreads)) * dutyFactor * 100)

  const gpuPctMap: Record<GpuIntensity, number> = {
    off: 0,
    low: 32,
    medium: 60,
    high: 84,
    max: 100,
  }
  const gpuPct = gpuSupported ? gpuPctMap[cfg.gpuIntensity] : 0
  return { cpuPct, gpuPct, cpuThreads: cfg.cpuThreads, gpuIntensity: cfg.gpuIntensity }
}

export function estimateTicketsPerSec(
  percent: number,
  maxCpuThreads: number,
  gpuSupported: boolean,
): number {
  const cfg = percentToMiningConfig(percent, maxCpuThreads, gpuSupported)
  const perCore = cfg.cpuThrottleMs > 10 ? 220_000 : cfg.cpuThrottleMs > 0 ? 380_000 : 580_000
  const cpuEst = cfg.cpuThreads * perCore

  const gpuMap: Record<GpuIntensity, number> = {
    off: 0,
    low: 45_000_000,
    medium: 145_000_000,
    high: 260_000_000,
    max: 390_000_000,
  }
  const gpuEst = gpuSupported ? gpuMap[cfg.gpuIntensity] : 0
  return Math.max(100_000, cpuEst + gpuEst)
}

export function formatHumanOdds(oneInX: number): string {
  if (!Number.isFinite(oneInX) || oneInX <= 1) return '1 in 1'
  if (oneInX >= 1e15) return `1 in ${(oneInX / 1e15).toFixed(1)} Quadrillion`
  if (oneInX >= 1e12) return `1 in ${(oneInX / 1e12).toFixed(1)} Trillion`
  if (oneInX >= 1e9) return `1 in ${(oneInX / 1e9).toFixed(1)} Billion`
  if (oneInX >= 1e6) return `1 in ${(oneInX / 1e6).toFixed(1)} Million`
  if (oneInX >= 1e3) return `1 in ${(oneInX / 1e3).toFixed(1)}K`
  return `1 in ${Math.round(oneInX).toLocaleString()}`
}

export function formatRateShort(tps: number): string {
  if (!Number.isFinite(tps) || tps <= 0) return '0 / sec'
  if (tps >= 1e9) return `${(tps / 1e9).toFixed(2)}B / sec`
  if (tps >= 1e6) return `${(tps / 1e6).toFixed(1)}M / sec`
  if (tps >= 1e3) return `${(tps / 1e3).toFixed(0)}K / sec`
  return `${Math.round(tps)} / sec`
}
