import {
  Flame,
  Pause,
  Play,
  Volume2,
  VolumeX,
  Wallet,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { PositionMatrix } from './components/PositionMatrix'
import { TachometerGauge } from './components/TachometerGauge'
import { WalletModal } from './components/WalletModal'
import { WhyZerosModal } from './components/WhyZerosModal'
import {
  buildBlockJob,
  countLeadingZeroBitsHex,
  type BuiltBlockJob,
} from './crypto/sha256d'
import {
  MiningManager,
  type DiscoveredShare,
  type TelemetrySnapshot,
} from './engine/miningManager'
import {
  POWER_TIERS,
  estimateTicketsPerSec,
  formatHumanOdds,
  formatRateShort,
  getTargetUtilization,
  getTierForPercent,
  percentToMiningConfig,
} from './engine/powerLevels'
import { probeWebGpu } from './engine/webgpuMiner'
import {
  FALLBACK_NETWORK_STATE,
  fetchLiveBitcoinNetwork,
  type BitcoinNetworkState,
} from './services/bitcoinFeed'
import {
  getActivePayoutAddress,
  loadOrCreateWalletStore,
  saveWalletStore,
  type WalletStore,
} from './services/walletService'
import { soundEngine } from './utils/sound'

const STORAGE_KEYS = {
  bestZeros: 'cyber_jackpot_best_zeros_v5',
  positionCounts: 'cyber_jackpot_pos_counts_v5',
}

const TREASURY_ADDRESS = 'bc1qsatoshisparkprotocolfee00000000000001'
const POSITION_SLOTS = 21

type Timeframe = 'day' | 'month' | 'year'

const TIMEFRAME_META: Record<Timeframe, { pill: string; seconds: number }> = {
  day: { pill: '24h', seconds: 86_400 },
  month: { pill: '30d', seconds: 86_400 * 30 },
  year: { pill: '1y', seconds: 86_400 * 365 },
}

interface RpgPopup {
  id: number
  delta: number
  newZeros: number
  targetZeros: number
}

function loadNumber(key: string): number {
  try {
    const v = Number(localStorage.getItem(key) || 0)
    return Number.isFinite(v) && v > 0 ? v : 0
  } catch {
    return 0
  }
}

function loadPositionCounts(): number[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.positionCounts)
    if (!raw) return new Array<number>(POSITION_SLOTS).fill(0)
    const parsed = JSON.parse(raw) as unknown
    if (Array.isArray(parsed)) {
      const out = new Array<number>(POSITION_SLOTS).fill(0)
      for (let i = 0; i < Math.min(parsed.length, POSITION_SLOTS); i++) {
        out[i] = Number(parsed[i]) > 0 ? Number(parsed[i]) : 0
      }
      return out
    }
  } catch {
    // ignore
  }
  return new Array<number>(POSITION_SLOTS).fill(0)
}

function countLeadingHexZeros(hex: string): number {
  let n = 0
  while (n < hex.length && hex[n] === '0') n++
  return n
}

export function App() {
  const maxCpuThreads = useMemo(
    () => (typeof navigator !== 'undefined' && navigator.hardwareConcurrency ? navigator.hardwareConcurrency : 4),
    [],
  )

  const [network, setNetwork] = useState<BitcoinNetworkState>(FALLBACK_NETWORK_STATE)
  const [gpuSupported, setGpuSupported] = useState(false)
  const [powerPercent, setPowerPercent] = useState(50)
  const [timeframe, setTimeframe] = useState<Timeframe>('year')

  const [walletStore, setWalletStore] = useState<WalletStore>(loadOrCreateWalletStore)
  const [walletModalOpen, setWalletModalOpen] = useState(false)
  const [whyZerosOpen, setWhyZerosOpen] = useState(false)
  const [soundOn, setSoundOn] = useState(true)

  const [telemetry, setTelemetry] = useState<TelemetrySnapshot>({
    running: false,
    totalHashrate: 0,
    cpuHashrate: 0,
    gpuHashrate: 0,
    sessionHashes: 0,
    activeCpuThreads: 0,
    gpuActive: false,
    startedAt: null,
    latestSampleHash: '0'.repeat(64),
    latestSampleNonce: 0,
    latestSampleEngine: 'CPU',
    positionCounts: new Array<number>(POSITION_SLOTS).fill(0),
    cpuUtilizationPct: 0,
    gpuUtilizationPct: 0,
  })

  const [savedPosCounts, setSavedPosCounts] = useState<number[]>(loadPositionCounts)
  const [bestZeros, setBestZeros] = useState<number>(() => loadNumber(STORAGE_KEYS.bestZeros))
  const [rpgPopups, setRpgPopups] = useState<RpgPopup[]>([])
  const [flashingPositions, setFlashingPositions] = useState<Set<number>>(new Set())
  const [jackpotWon, setJackpotWon] = useState<DiscoveredShare | null>(null)

  const lastPowerChangeAtRef = useRef<number>(0)
  const extraNonceRef = useRef<number>(Math.floor(Math.random() * 999_999))
  const savedPosRef = useRef<number[]>(savedPosCounts)
  const prevSessionPosRef = useRef<number[]>(new Array<number>(POSITION_SLOTS).fill(0))
  const lastPersistedHashesRef = useRef<number>(0)
  const bestZerosRef = useRef<number>(bestZeros)
  const lastAnnouncedZerosRef = useRef<number>(bestZeros)
  const lastChimeAtRef = useRef<number>(0)
  const targetZerosRef = useRef<number>(20)
  const managerRef = useRef<MiningManager | null>(null)

  const activePayoutAddress = useMemo(
    () => getActivePayoutAddress(walletStore),
    [walletStore],
  )

  const currentJob: BuiltBlockJob = useMemo(() => {
    return buildBlockJob({
      height: network.blockHeight + 1,
      prevBlockHash: network.latestBlockHash,
      bits: network.bits,
      timestamp: Math.floor(network.lastUpdated / 1000),
      userAddress: activePayoutAddress,
      treasuryAddress: TREASURY_ADDRESS,
      extraNonce: extraNonceRef.current,
      rewardSats: Math.round(network.blockRewardBtc * 1e8),
      feeSats: Math.round(network.estimatedFeeBtc * 1e8),
    })
  }, [network, activePayoutAddress])

  const targetZeros = useMemo(
    () => Math.max(8, Math.ceil(countLeadingZeroBitsHex(currentJob.targetHex) / 4)),
    [currentJob.targetHex],
  )

  useEffect(() => {
    targetZerosRef.current = targetZeros
  }, [targetZeros])

  const handleUpdateWalletStore = useCallback((next: WalletStore) => {
    setWalletStore(next)
    saveWalletStore(next)
  }, [])

  const triggerPositionFlash = useCallback((positions: number[]) => {
    if (positions.length === 0) return
    setFlashingPositions((prev) => {
      const next = new Set(prev)
      for (const p of positions) next.add(p)
      return next
    })
    window.setTimeout(() => {
      setFlashingPositions((prev) => {
        const next = new Set(prev)
        for (const p of positions) next.delete(p)
        return next
      })
    }, 450)
  }, [])

  useEffect(() => {
    const mgr = new MiningManager(
      {
        onTelemetry: (snap) => {
          setTelemetry(snap)

          const newlyLit: number[] = []
          for (let pos = 5; pos < POSITION_SLOTS; pos++) {
            const cur = snap.positionCounts[pos] ?? 0
            const prev = prevSessionPosRef.current[pos] ?? 0
            if (cur > prev) {
              newlyLit.push(pos)
            }
          }
          prevSessionPosRef.current = snap.positionCounts.slice()
          if (newlyLit.length > 0) {
            triggerPositionFlash(newlyLit)
          }

          if (snap.sessionHashes - lastPersistedHashesRef.current >= 500_000) {
            lastPersistedHashesRef.current = snap.sessionHashes
            const combined = savedPosRef.current.map((v, i) => v + (snap.positionCounts[i] ?? 0))
            try {
              localStorage.setItem(STORAGE_KEYS.positionCounts, JSON.stringify(combined))
            } catch {
              // ignore
            }
          }
        },
        onShare: (share) => {
          const zeros = countLeadingHexZeros(share.displayHash)
          if (zeros > bestZerosRef.current && zeros >= 5) {
            bestZerosRef.current = zeros
            setBestZeros(zeros)
            try {
              localStorage.setItem(STORAGE_KEYS.bestZeros, String(zeros))
            } catch {
              // ignore
            }

            const now = Date.now()
            const delta = zeros - lastAnnouncedZerosRef.current
            if (delta >= 1 && (now - lastChimeAtRef.current >= 900 || delta >= 2)) {
              const displayDelta = lastAnnouncedZerosRef.current > 0 ? delta : zeros
              lastAnnouncedZerosRef.current = zeros
              lastChimeAtRef.current = now

              const popId = now + Math.random()
              setRpgPopups((prev) => [
                ...prev.slice(-1),
                {
                  id: popId,
                  delta: displayDelta,
                  newZeros: zeros,
                  targetZeros: targetZerosRef.current,
                },
              ])
              triggerPositionFlash([zeros])
              soundEngine.playNewBestShare(zeros * 4)

              window.setTimeout(() => {
                setRpgPopups((prev) => prev.filter((p) => p.id !== popId))
              }, 2250)
            }
          }
        },
        onBlockFound: (share) => {
          setJackpotWon(share)
          soundEngine.playNewBestShare(64)
        },
        onGpuError: () => {
          // Silently continue on CPU
        },
      },
      0,
    )
    managerRef.current = mgr
    return () => {
      mgr.destroy()
      managerRef.current = null
    }
  }, [triggerPositionFlash])

  useEffect(() => {
    probeWebGpu().then((info) => setGpuSupported(info.supported))
  }, [])

  useEffect(() => {
    managerRef.current?.updateJob(currentJob)
  }, [currentJob])

  useEffect(() => {
    const loadNet = async () => {
      const next = await fetchLiveBitcoinNetwork()
      setNetwork((prev) => {
        if (next.blockHeight !== prev.blockHeight) extraNonceRef.current += 1
        return next
      })
    }
    loadNet()
    const timer = window.setInterval(loadNet, 30_000)
    return () => clearInterval(timer)
  }, [])

  const handlePowerChange = useCallback(
    (nextPercent: number) => {
      const clamped = Math.max(10, Math.min(100, Math.round(nextPercent)))
      setPowerPercent(clamped)
      lastPowerChangeAtRef.current = Date.now()
      if (telemetry.running) {
        const cfg = percentToMiningConfig(clamped, maxCpuThreads, gpuSupported)
        managerRef.current?.updateConfig(cfg)
      }
    },
    [telemetry.running, maxCpuThreads, gpuSupported],
  )

  const handlePlayStop = useCallback(async () => {
    if (telemetry.running) {
      soundEngine.playIgnition(false)
      const combined = savedPosRef.current.map((v, i) => v + (telemetry.positionCounts[i] ?? 0))
      savedPosRef.current = combined
      setSavedPosCounts(combined)
      try {
        localStorage.setItem(STORAGE_KEYS.positionCounts, JSON.stringify(combined))
      } catch {
        // ignore
      }
      managerRef.current?.stop()
      return
    }

    lastPowerChangeAtRef.current = Date.now()
    const latestStored = loadPositionCounts()
    savedPosRef.current = latestStored
    setSavedPosCounts(latestStored)
    prevSessionPosRef.current = new Array<number>(POSITION_SLOTS).fill(0)
    lastPersistedHashesRef.current = 0
    soundEngine.playIgnition(true)
    const cfg = percentToMiningConfig(powerPercent, maxCpuThreads, gpuSupported)
    await managerRef.current?.start(currentJob, cfg)
  }, [
    telemetry.running,
    telemetry.positionCounts,
    powerPercent,
    maxCpuThreads,
    gpuSupported,
    currentJob,
  ])

  const resetRecords = () => {
    const empty = new Array<number>(POSITION_SLOTS).fill(0)
    bestZerosRef.current = 0
    lastAnnouncedZerosRef.current = 0
    lastChimeAtRef.current = 0
    savedPosRef.current = empty
    prevSessionPosRef.current = empty
    setBestZeros(0)
    setSavedPosCounts(empty)
    setRpgPopups([])
    try {
      localStorage.removeItem(STORAGE_KEYS.bestZeros)
      localStorage.removeItem(STORAGE_KEYS.positionCounts)
    } catch {
      // ignore
    }
  }

  const toggleSound = () => {
    setSoundOn((prev) => {
      soundEngine.enabled = !prev
      return !prev
    })
  }

  const jackpotBtc = network.blockRewardBtc + network.estimatedFeeBtc
  const jackpotUsd = jackpotBtc * network.btcPriceUsd
  const tier = getTierForPercent(powerPercent)
  const targetUtil = getTargetUtilization(powerPercent, maxCpuThreads, gpuSupported)

  const estBaseTps = estimateTicketsPerSec(POWER_TIERS[0].percent, maxCpuThreads, gpuSupported)
  const estCurrentTps = estimateTicketsPerSec(powerPercent, maxCpuThreads, gpuSupported)
  const estMaxTps = estimateTicketsPerSec(100, maxCpuThreads, gpuSupported)

  const recentlyAdjusted = Date.now() - lastPowerChangeAtRef.current < 1400
  const effectiveTps =
    telemetry.running && telemetry.totalHashrate > 0 && !recentlyAdjusted
      ? telemetry.totalHashrate
      : estCurrentTps

  const hashesPerBlock = network.difficulty * 4_294_967_296
  const tf = TIMEFRAME_META[timeframe]
  const oneInOdds = Math.max(1, hashesPerBlock / (effectiveTps * tf.seconds))
  const boostMultiplier = Math.max(1, Math.round(effectiveTps / estBaseTps))
  const boostBarPct = Math.min(
    100,
    Math.max(
      8,
      (Math.log10(Math.max(1, effectiveTps / estBaseTps)) /
        Math.log10(Math.max(2, estMaxTps / estBaseTps))) *
        100,
    ),
  )

  const livePositionCounts = useMemo(() => {
    if (!telemetry.running) return savedPosCounts
    return savedPosCounts.map((v, i) => v + (telemetry.positionCounts[i] ?? 0))
  }, [savedPosCounts, telemetry.running, telemetry.positionCounts])

  // Real measured live CPU & GPU duty cycles straight from workers & WebGPU loop!
  const liveCpuPct = telemetry.running ? telemetry.cpuUtilizationPct : 0
  const liveGpuPct = telemetry.running && telemetry.gpuActive ? telemetry.gpuUtilizationPct : 0
  const needsBackup = walletStore.mode === 'generated' && !walletStore.generated.backedUp

  return (
    <div className="bg-cyber flex min-h-screen flex-col items-center justify-center px-3.5 py-5 sm:px-6 sm:py-8">
      <main className="w-full max-w-[640px] space-y-3.5">
        {jackpotWon && (
          <div className="rounded-2xl border-2 border-[#ffe066] bg-[#ffb800]/20 p-5 text-center shadow-[0_0_50px_rgba(255,184,0,0.5)]">
            <div className="font-mono text-xs font-extrabold uppercase tracking-[0.26em] text-[#ffe066]">
              JACKPOT HIT
            </div>
            <div className="mt-1 text-4xl font-black text-white">
              ${Math.round(jackpotUsd).toLocaleString()}
            </div>
          </div>
        )}

        {/* 1. BITCOIN LOTTO HERO + MINE TRIGGER */}
        <section className="cyber-panel rounded-2xl p-5 sm:p-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#f7931a] font-mono text-sm font-black text-[#06070b] shadow-[0_0_14px_rgba(247,147,26,0.55)]">
                  ₿
                </span>
                <span className="font-mono text-xs font-extrabold uppercase tracking-[0.2em] text-[#ffd166]">
                  Bitcoin Lotto
                </span>
                <span className="rounded-md border border-[#f7931a]/40 bg-[#f7931a]/15 px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-[#f7931a] tabular-nums">
                  {jackpotBtc.toFixed(2)} BTC
                </span>
              </div>
              <h1 className="cyber-jackpot mt-1.5 text-5xl font-black tracking-tight tabular-nums sm:text-6xl">
                ${Math.round(jackpotUsd).toLocaleString()}
              </h1>
            </div>

            {/* Wallet (with backup indicator if generated & unsaved) + Sound */}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setWalletModalOpen(true)}
                className={`relative flex h-10 items-center gap-1.5 rounded-xl border px-3 font-mono text-xs font-bold transition ${
                  needsBackup
                    ? 'border-[#f7931a]/65 bg-[#f7931a]/15 text-[#ffd166] hover:border-[#f7931a]'
                    : 'border-white/12 bg-white/[0.04] text-slate-300 hover:border-[#f7931a]/60 hover:text-white'
                }`}
                aria-label="Your Bitcoin Wallet"
              >
                <Wallet className={`h-3.5 w-3.5 ${needsBackup ? 'text-[#f7931a]' : 'text-[#ffd166]'}`} />
                <span className="hidden sm:inline">Wallet</span>
                {needsBackup && (
                  <span className="rounded bg-[#f7931a] px-1 py-0.5 text-[9px] font-black uppercase text-[#06070b]">
                    Save
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={toggleSound}
                className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/12 bg-white/[0.04] text-slate-300 transition hover:border-[#f7931a]/60 hover:text-white"
                aria-label={soundOn ? 'Mute sound' : 'Unmute sound'}
              >
                {soundOn ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center">
            <button
              type="button"
              onClick={handlePlayStop}
              className={`flex min-h-[54px] flex-1 items-center justify-center gap-2.5 rounded-xl px-6 font-mono text-base font-black uppercase tracking-[0.14em] ${
                telemetry.running ? 'btn-cyber-stop' : 'btn-cyber-start'
              }`}
            >
              {telemetry.running ? (
                <>
                  <Pause className="h-5 w-5 fill-current" />
                  Stop Mining
                </>
              ) : (
                <>
                  <Play className="h-5 w-5 fill-current" />
                  Mine Bitcoin
                </>
              )}
            </button>

            <div className="flex min-h-[54px] items-center justify-between rounded-xl border border-white/10 bg-black/50 px-4 sm:min-w-[190px] sm:flex-col sm:items-end sm:justify-center">
              <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-slate-500">
                Speed
              </span>
              <span
                className="font-mono text-sm font-extrabold tabular-nums"
                style={{ color: telemetry.running ? tier.neonHex : '#64748b' }}
              >
                {telemetry.running ? formatRateShort(telemetry.totalHashrate) : '0 / sec'}
              </span>
            </div>
          </div>
        </section>

        {/* 2. REAL MEASURED CPU & GPU TACHOMETERS */}
        <section className="grid grid-cols-2 gap-3.5">
          <TachometerGauge
            label="CPU"
            sublabel={
              telemetry.running
                ? `${telemetry.activeCpuThreads}/${maxCpuThreads} cores`
                : `idle · ${targetUtil.cpuThreads}T set`
            }
            percent={liveCpuPct}
            active={telemetry.running}
            color="#22ff88"
          />
          <TachometerGauge
            label="GPU"
            sublabel={
              !gpuSupported
                ? 'offline'
                : telemetry.running && telemetry.gpuActive
                  ? `${formatRateShort(telemetry.gpuHashrate)}`
                  : `idle · ${targetUtil.gpuIntensity.toUpperCase()}`
            }
            percent={liveGpuPct}
            active={telemetry.running && telemetry.gpuActive}
            color="#00e5ff"
            unavailable={!gpuSupported}
          />
        </section>

        {/* 3. LIVE TICKETS BY POSITION (1..20) + "Why 20 zeros?" */}
        <PositionMatrix
          positionCounts={livePositionCounts}
          targetZeros={targetZeros}
          bestZeros={bestZeros}
          flashingPositions={flashingPositions}
          onReset={resetRecords}
          onOpenWhyZeros={() => setWhyZerosOpen(true)}
          rpgPopups={rpgPopups}
        />

        {/* 4. WIN ODDS & POWER THROTTLE */}
        <section className="cyber-panel rounded-2xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono text-[11px] font-extrabold uppercase tracking-[0.16em] text-slate-400">
              Win Chance
            </span>
            <div
              className="inline-flex rounded-xl border border-white/10 bg-black/60 p-0.5 font-mono text-xs font-bold"
              role="group"
              aria-label="Odds duration"
            >
              {(['day', 'month', 'year'] as Timeframe[]).map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setTimeframe(k)}
                  className={`min-h-[32px] rounded-lg px-3 transition ${
                    timeframe === k
                      ? 'bg-white text-[#05060a]'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {TIMEFRAME_META[k].pill}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-baseline justify-between gap-2">
            <div className="font-mono text-3xl font-black tracking-tight text-white tabular-nums sm:text-[34px]">
              {formatHumanOdds(oneInOdds)}
            </div>
            <span
              className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 font-mono text-xs font-extrabold uppercase"
              style={{
                borderColor: `${tier.neonHex}66`,
                backgroundColor: `${tier.neonHex}1c`,
                color: tier.neonHex,
              }}
            >
              <Flame className="h-3.5 w-3.5" />
              {boostMultiplier > 1 ? `${boostMultiplier}× odds` : '1× base'}
            </span>
          </div>

          <div className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-[#131826]">
            <div
              className="h-full rounded-full transition-all duration-300"
              style={{
                width: `${boostBarPct}%`,
                backgroundColor: tier.neonHex,
                boxShadow: `0 0 14px ${tier.glowRgba}`,
              }}
            />
          </div>

          {/* Power Level Throttle */}
          <div className="mt-5 border-t border-white/8 pt-4">
            <div className="flex items-center justify-between">
              <label
                htmlFor="power-level-slider"
                className="font-mono text-[11px] font-extrabold uppercase tracking-[0.16em] text-slate-400"
              >
                Throttle
              </label>
              <span className="font-mono text-xs font-extrabold" style={{ color: tier.neonHex }}>
                {tier.label.toUpperCase()} · {powerPercent}%
              </span>
            </div>

            <div className="mt-2.5 grid grid-cols-4 gap-2">
              {POWER_TIERS.map((t) => {
                const active = tier.id === t.id
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => handlePowerChange(t.percent)}
                    className={`min-h-[44px] rounded-xl border font-mono text-xs font-extrabold uppercase transition ${
                      active
                        ? t.activeBtnClass
                        : 'border-white/10 bg-black/45 text-slate-400 hover:border-white/25 hover:text-white'
                    }`}
                  >
                    {t.label}
                  </button>
                )
              })}
            </div>

            <div className="mt-3.5">
              <input
                id="power-level-slider"
                type="range"
                min={10}
                max={100}
                value={powerPercent}
                onChange={(e) => handlePowerChange(Number(e.target.value))}
                className="cyber-slider w-full"
                style={{ '--slider-accent': tier.neonHex } as React.CSSProperties}
              />
            </div>
          </div>
        </section>
      </main>

      {walletModalOpen && (
        <WalletModal
          open={walletModalOpen}
          onClose={() => setWalletModalOpen(false)}
          walletStore={walletStore}
          onUpdateStore={handleUpdateWalletStore}
          btcPriceUsd={network.btcPriceUsd}
        />
      )}

      {whyZerosOpen && (
        <WhyZerosModal
          open={whyZerosOpen}
          onClose={() => setWhyZerosOpen(false)}
          targetZeros={targetZeros}
          jackpotUsd={jackpotUsd}
          jackpotBtc={jackpotBtc}
        />
      )}
    </div>
  )
}

export default App
