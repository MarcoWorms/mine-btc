import { difficultyToBits } from '../crypto/sha256d'

export interface BitcoinNetworkState {
  source: 'mempool.space' | 'fallback'
  blockHeight: number
  latestBlockHash: string
  latestBlockTime: number // unix seconds
  difficulty: number
  bits: number
  btcPriceUsd: number
  fastestFeeSatVb: number
  halfHourFeeSatVb: number
  mempoolCount: number
  blockRewardBtc: number
  estimatedFeeBtc: number
  lastUpdated: number
}

// Sensible realistic fallback snapshot if offline or API is rate-limited
export const FALLBACK_NETWORK_STATE: BitcoinNetworkState = {
  source: 'fallback',
  blockHeight: 974210,
  latestBlockHash: '000000000000000000018a9f3e7c4b2d9012f6e5c3a4b8d1e7f2a0c5d8b1e4a9',
  latestBlockTime: Math.floor(Date.now() / 1000) - 240,
  difficulty: 121_500_000_000_000,
  bits: difficultyToBits(121_500_000_000_000),
  btcPriceUsd: 96500,
  fastestFeeSatVb: 12,
  halfHourFeeSatVb: 8,
  mempoolCount: 38420,
  blockRewardBtc: 3.125,
  estimatedFeeBtc: 0.085,
  lastUpdated: Date.now(),
}

async function fetchJson<T>(url: string, timeoutMs = 6000): Promise<T> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetch(url, { signal: controller.signal })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    return (await res.json()) as T
  } finally {
    clearTimeout(timer)
  }
}

interface MempoolBlock {
  id: string
  height: number
  timestamp: number
  bits: number
  difficulty: number
  extras?: {
    totalFees?: number
    reward?: number
  }
}

interface MempoolFees {
  fastestFee: number
  halfHourFee: number
}

interface MempoolPrices {
  USD: number
}

interface MempoolStats {
  count: number
}

/**
 * Fetches real live Bitcoin mainnet tip, bits, difficulty, price, and fee telemetry
 * directly from mempool.space public APIs (CORS enabled).
 */
export async function fetchLiveBitcoinNetwork(
  previous?: BitcoinNetworkState,
): Promise<BitcoinNetworkState> {
  const base = previous ?? FALLBACK_NETWORK_STATE

  const [blocksRes, feesRes, priceRes, mempoolRes] = await Promise.allSettled([
    fetchJson<MempoolBlock[]>('https://mempool.space/api/v1/blocks'),
    fetchJson<MempoolFees>('https://mempool.space/api/v1/fees/recommended'),
    fetchJson<MempoolPrices>('https://mempool.space/api/v1/prices'),
    fetchJson<MempoolStats>('https://mempool.space/api/mempool'),
  ])

  const tip =
    blocksRes.status === 'fulfilled' && Array.isArray(blocksRes.value) && blocksRes.value.length > 0
      ? blocksRes.value[0]
      : null

  const fees = feesRes.status === 'fulfilled' ? feesRes.value : null
  const prices = priceRes.status === 'fulfilled' ? priceRes.value : null
  const mempool = mempoolRes.status === 'fulfilled' ? mempoolRes.value : null

  if (!tip && !fees && !prices) {
    return { ...base, lastUpdated: Date.now() }
  }

  const height = tip?.height ?? base.blockHeight
  const halvings = Math.floor(height / 210_000)
  const blockRewardBtc = 50 / Math.pow(2, halvings)
  const estimatedFeeBtc =
    tip?.extras?.totalFees != null ? tip.extras.totalFees / 1e8 : base.estimatedFeeBtc

  return {
    source: tip ? 'mempool.space' : base.source,
    blockHeight: height,
    latestBlockHash: tip?.id ?? base.latestBlockHash,
    latestBlockTime: tip?.timestamp ?? base.latestBlockTime,
    difficulty: tip?.difficulty ?? base.difficulty,
    bits: tip?.bits ?? (tip?.difficulty ? difficultyToBits(tip.difficulty) : base.bits),
    btcPriceUsd: prices?.USD ?? base.btcPriceUsd,
    fastestFeeSatVb: fees?.fastestFee ?? base.fastestFeeSatVb,
    halfHourFeeSatVb: fees?.halfHourFee ?? base.halfHourFeeSatVb,
    mempoolCount: mempool?.count ?? base.mempoolCount,
    blockRewardBtc,
    estimatedFeeBtc,
    lastUpdated: Date.now(),
  }
}

export function formatHashrate(hps: number): { value: string; unit: string } {
  if (!Number.isFinite(hps) || hps <= 0) return { value: '0.00', unit: 'H/s' }
  if (hps >= 1e12) return { value: (hps / 1e12).toFixed(2), unit: 'TH/s' }
  if (hps >= 1e9) return { value: (hps / 1e9).toFixed(2), unit: 'GH/s' }
  if (hps >= 1e6) return { value: (hps / 1e6).toFixed(2), unit: 'MH/s' }
  if (hps >= 1e3) return { value: (hps / 1e3).toFixed(1), unit: 'KH/s' }
  return { value: hps.toFixed(0), unit: 'H/s' }
}

export function formatDifficulty(diff: number): string {
  if (!Number.isFinite(diff) || diff <= 0) return '0'
  if (diff >= 1e12) return `${(diff / 1e12).toFixed(2)} T`
  if (diff >= 1e9) return `${(diff / 1e9).toFixed(2)} G`
  if (diff >= 1e6) return `${(diff / 1e6).toFixed(2)} M`
  if (diff >= 1e3) return `${(diff / 1e3).toFixed(2)} K`
  if (diff >= 1) return diff.toFixed(2)
  if (diff >= 0.001) return diff.toFixed(4)
  return diff.toExponential(2)
}

export function formatLargeNumber(n: number): string {
  if (n >= 1e12) return `${(n / 1e12).toFixed(2)}T`
  if (n >= 1e9) return `${(n / 1e9).toFixed(2)}B`
  if (n >= 1e6) return `${(n / 1e6).toFixed(2)}M`
  if (n >= 1e3) return `${(n / 1e3).toFixed(1)}K`
  return Math.floor(n).toLocaleString()
}
