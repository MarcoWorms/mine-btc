import {
  bitsToTarget,
  hashHeaderWithNonce,
  type BuiltBlockJob,
} from '../crypto/sha256d'
import { WebGpuMiner, type GpuIntensity } from './webgpuMiner'

export interface DiscoveredShare {
  id: string
  timestamp: number
  blockHeight: number
  nonce: number
  displayHash: string
  leadingZeroBits: number
  difficulty: number
  engine: 'CPU' | 'WebGPU'
  isBlockFound: boolean
}

export interface TelemetrySnapshot {
  running: boolean
  totalHashrate: number
  cpuHashrate: number
  gpuHashrate: number
  sessionHashes: number
  activeCpuThreads: number
  gpuActive: boolean
  startedAt: number | null
  latestSampleHash: string
  latestSampleNonce: number
  latestSampleEngine: 'CPU' | 'WebGPU'
  /** Exact session count of tickets that landed N leading hex zeros (index 1..20) */
  positionCounts: number[]
  /** Real measured CPU utilization across logical cores (0..100%) */
  cpuUtilizationPct: number
  /** Real measured WebGPU compute duty cycle (0..100%) */
  gpuUtilizationPct: number
}

export interface MiningConfig {
  cpuThreads: number
  cpuThrottleMs: number
  gpuIntensity: GpuIntensity
  keepAwake: boolean
}

interface WorkerProgressMsg {
  type: 'progress'
  workerId: number
  jobId: string
  hashes: number
  elapsedMs: number
  dutyCycle?: number
  bestNonce: number
  bestTop: number
  bestMid: number
  rareNonces: number[]
  zeroHist?: number[]
}

interface TelemetryListeners {
  onTelemetry: (snap: TelemetrySnapshot) => void
  onShare: (share: DiscoveredShare, isNewBest: boolean) => void
  onBlockFound: (share: DiscoveredShare) => void
  onGpuError: (err: string) => void
}

const POSITION_SLOTS = 21 // index 0..20

export class MiningManager {
  private workers: Worker[] = []
  private workerRates = new Map<number, number>()
  private workerDuties = new Map<number, number>()
  private gpuMiner = new WebGpuMiner()
  private gpuLoopActive = false
  private gpuRate = 0
  private gpuDutyPct = 0
  private gpuNonceCursor = 0x80000000
  private logicalCores =
    typeof navigator !== 'undefined' && navigator.hardwareConcurrency
      ? navigator.hardwareConcurrency
      : 4

  private running = false
  private startedAt: number | null = null
  private sessionHashes = 0
  private positionCounts = new Array<number>(POSITION_SLOTS).fill(0)
  private currentJob: BuiltBlockJob | null = null
  private config: MiningConfig = {
    cpuThreads: 2,
    cpuThrottleMs: 0,
    gpuIntensity: 'off',
    keepAwake: true,
  }

  private bestDifficulty = 0
  private latestSampleHash = '0'.repeat(64)
  private latestSampleNonce = 0
  private latestSampleEngine: 'CPU' | 'WebGPU' = 'CPU'
  private telemetryTimer: number | null = null
  private wakeLock: WakeLockSentinel | null = null
  private listeners: TelemetryListeners

  constructor(listeners: TelemetryListeners, initialBestDiff = 0) {
    this.listeners = listeners
    this.bestDifficulty = initialBestDiff
  }

  setInitialBestDifficulty(diff: number): void {
    this.bestDifficulty = Math.max(this.bestDifficulty, diff)
  }

  async verifyGpuGenesis(): Promise<boolean> {
    return this.gpuMiner.verifyGenesisBlock()
  }

  async start(job: BuiltBlockJob, config: MiningConfig): Promise<void> {
    this.stop()
    this.currentJob = job
    this.config = { ...config }
    this.running = true
    this.startedAt = Date.now()
    this.sessionHashes = 0
    this.positionCounts = new Array<number>(POSITION_SLOTS).fill(0)
    this.workerRates.clear()
    this.workerDuties.clear()
    this.gpuRate = 0
    this.gpuDutyPct = 0

    if (config.keepAwake) {
      this.acquireWakeLock().catch(() => {})
    }

    this.spawnCpuWorkers(config.cpuThreads, config.cpuThrottleMs)

    if (config.gpuIntensity !== 'off') {
      this.startGpuLoop()
    }

    this.telemetryTimer = window.setInterval(() => {
      this.emitTelemetry()
    }, 220)
    this.emitTelemetry()
  }

  updateJob(job: BuiltBlockJob): void {
    this.currentJob = job
    if (!this.running) return

    const totalWorkers = Math.max(1, this.workers.length)
    this.workers.forEach((w, idx) => {
      w.postMessage({
        type: 'update_job',
        jobId: job.jobId,
        midstate: job.midstate.midstate,
        tail0: job.midstate.tail0,
        tail1: job.midstate.tail1,
        tail2: job.midstate.tail2,
        startNonce: idx,
        stride: totalWorkers,
      })
    })
  }

  updateConfig(next: Partial<MiningConfig>): void {
    const prev = this.config
    this.config = { ...this.config, ...next }

    if (next.keepAwake !== undefined && this.running) {
      if (next.keepAwake) this.acquireWakeLock().catch(() => {})
      else this.releaseWakeLock()
    }

    if (!this.running) return

    if (next.cpuThreads !== undefined && next.cpuThreads !== prev.cpuThreads) {
      this.terminateCpuWorkers()
      this.spawnCpuWorkers(this.config.cpuThreads, this.config.cpuThrottleMs)
    } else if (next.cpuThrottleMs !== undefined && next.cpuThrottleMs !== prev.cpuThrottleMs) {
      this.workers.forEach((w) => w.postMessage({ type: 'throttle', throttleMs: this.config.cpuThrottleMs }))
    }

    if (next.gpuIntensity !== undefined && next.gpuIntensity !== prev.gpuIntensity) {
      if (this.config.gpuIntensity === 'off') {
        this.gpuLoopActive = false
        this.gpuRate = 0
        this.gpuDutyPct = 0
      } else if (!this.gpuLoopActive) {
        this.startGpuLoop()
      }
    }
  }

  stop(): void {
    this.running = false
    this.gpuLoopActive = false
    this.gpuRate = 0
    this.gpuDutyPct = 0
    this.terminateCpuWorkers()
    if (this.telemetryTimer !== null) {
      clearInterval(this.telemetryTimer)
      this.telemetryTimer = null
    }
    this.releaseWakeLock()
    this.emitTelemetry()
  }

  destroy(): void {
    this.stop()
    this.gpuMiner.destroy()
  }

  private mergeZeroHist(hist?: number[]): void {
    if (!hist) return
    const limit = Math.min(hist.length, POSITION_SLOTS)
    for (let i = 0; i < limit; i++) {
      this.positionCounts[i] += hist[i]
    }
  }

  private spawnCpuWorkers(count: number, throttleMs: number): void {
    if (!this.currentJob || count <= 0) return
    const job = this.currentJob
    const safeCount = Math.max(0, Math.min(64, Math.floor(count)))
    const baseOffset = Math.floor(Math.random() * 1_000_000)

    for (let i = 0; i < safeCount; i++) {
      const worker = new Worker(new URL('./cpuWorker.ts', import.meta.url), { type: 'module' })
      worker.onmessage = (ev: MessageEvent<WorkerProgressMsg>) => {
        this.handleCpuProgress(ev.data)
      }
      worker.postMessage({
        type: 'start',
        workerId: i,
        jobId: job.jobId,
        midstate: job.midstate.midstate,
        tail0: job.midstate.tail0,
        tail1: job.midstate.tail1,
        tail2: job.midstate.tail2,
        startNonce: (baseOffset + i) >>> 0,
        stride: safeCount,
        throttleMs,
      })
      this.workers.push(worker)
    }
  }

  private terminateCpuWorkers(): void {
    for (const w of this.workers) {
      w.postMessage({ type: 'stop' })
      w.terminate()
    }
    this.workers = []
    this.workerRates.clear()
    this.workerDuties.clear()
  }

  private handleCpuProgress(msg: WorkerProgressMsg): void {
    if (!this.running || !this.currentJob || msg.jobId !== this.currentJob.jobId) return

    const rate = (msg.hashes / msg.elapsedMs) * 1000
    const prevRate = this.workerRates.get(msg.workerId) ?? rate
    this.workerRates.set(msg.workerId, prevRate * 0.65 + rate * 0.35)
    const duty = Math.max(0, Math.min(1, msg.dutyCycle ?? 1))
    const prevDuty = this.workerDuties.get(msg.workerId) ?? duty
    this.workerDuties.set(msg.workerId, prevDuty * 0.6 + duty * 0.4)
    this.sessionHashes += msg.hashes
    this.mergeZeroHist(msg.zeroHist)

    this.inspectCandidateNonce(msg.bestNonce, 'CPU', true)

    for (const rn of msg.rareNonces) {
      if (rn !== msg.bestNonce) {
        this.inspectCandidateNonce(rn, 'CPU', false)
      }
    }
  }

  private async startGpuLoop(): Promise<void> {
    if (this.gpuLoopActive) return
    this.gpuLoopActive = true
    try {
      const ok = await this.gpuMiner.init()
      if (!ok) {
        this.gpuLoopActive = false
        this.listeners.onGpuError('WebGPU adapter could not be initialized.')
        return
      }

      while (this.running && this.gpuLoopActive && this.config.gpuIntensity !== 'off') {
        const job = this.currentJob
        if (!job) break
        const intensity = this.config.gpuIntensity
        const startNonce = this.gpuNonceCursor >>> 0

        const result = await this.gpuMiner.runBatch(job.midstate, startNonce, intensity)
        if (!this.running || !this.gpuLoopActive) break

        this.gpuNonceCursor = (this.gpuNonceCursor + result.hashes) >>> 0
        this.sessionHashes += result.hashes
        this.mergeZeroHist(result.zeroHist)
        const instantRate = (result.hashes / result.elapsedMs) * 1000
        this.gpuRate = this.gpuRate === 0 ? instantRate : this.gpuRate * 0.6 + instantRate * 0.4

        this.inspectCandidateNonce(result.sampleNonce, 'WebGPU', true)

        for (const nonce of result.rareNonces) {
          this.inspectCandidateNonce(nonce, 'WebGPU', false)
        }

        const pauseMs = this.gpuMiner.getPauseMs(intensity)
        const sleepStart = performance.now()
        if (pauseMs > 0) {
          await new Promise((r) => setTimeout(r, pauseMs))
        } else {
          await new Promise((r) => setTimeout(r, 0))
        }
        const actualIdleMs = Math.max(0, performance.now() - sleepStart)
        const instantDutyPct = (result.elapsedMs / Math.max(0.1, result.elapsedMs + actualIdleMs)) * 100
        this.gpuDutyPct =
          this.gpuDutyPct === 0 ? instantDutyPct : this.gpuDutyPct * 0.65 + instantDutyPct * 0.35
      }
    } catch (err) {
      this.gpuLoopActive = false
      this.gpuRate = 0
      this.gpuDutyPct = 0
      this.listeners.onGpuError(err instanceof Error ? err.message : 'WebGPU compute error')
    }
  }

  private inspectCandidateNonce(nonce: number, engine: 'CPU' | 'WebGPU', updateSample: boolean): void {
    const job = this.currentJob
    if (!job) return
    const { displayHash, leadingZeroBits, difficulty } = hashHeaderWithNonce(job.header80, nonce)

    if (updateSample) {
      this.latestSampleHash = displayHash
      this.latestSampleNonce = nonce >>> 0
      this.latestSampleEngine = engine
    }

    const isNewBest = difficulty > this.bestDifficulty
    const target = bitsToTarget(job.bits)
    const hashVal = BigInt('0x' + displayHash)
    const isBlockFound = hashVal <= target

    if (isNewBest || isBlockFound || leadingZeroBits >= 18) {
      if (isNewBest) {
        this.bestDifficulty = difficulty
      }
      const share: DiscoveredShare = {
        id: `${job.height}-${nonce}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: Date.now(),
        blockHeight: job.height,
        nonce: nonce >>> 0,
        displayHash,
        leadingZeroBits,
        difficulty,
        engine,
        isBlockFound,
      }
      this.listeners.onShare(share, isNewBest)
      if (isBlockFound) {
        this.listeners.onBlockFound(share)
      }
    }
  }

  private emitTelemetry(): void {
    let cpuRate = 0
    for (const r of this.workerRates.values()) cpuRate += r
    let dutySum = 0
    for (const d of this.workerDuties.values()) dutySum += d
    const cpuUtilizationPct = this.running
      ? Math.min(100, Math.round((dutySum / Math.max(1, this.logicalCores)) * 100))
      : 0
    const gpuRate = this.gpuLoopActive ? this.gpuRate : 0
    const gpuUtilizationPct =
      this.running && this.gpuLoopActive ? Math.min(100, Math.round(this.gpuDutyPct)) : 0

    this.listeners.onTelemetry({
      running: this.running,
      totalHashrate: this.running ? cpuRate + gpuRate : 0,
      cpuHashrate: this.running ? cpuRate : 0,
      gpuHashrate: this.running ? gpuRate : 0,
      sessionHashes: this.sessionHashes,
      activeCpuThreads: this.running ? this.workers.length : 0,
      gpuActive: this.running && this.gpuLoopActive,
      startedAt: this.startedAt,
      latestSampleHash: this.latestSampleHash,
      latestSampleNonce: this.latestSampleNonce,
      latestSampleEngine: this.latestSampleEngine,
      positionCounts: this.positionCounts.slice(),
      cpuUtilizationPct,
      gpuUtilizationPct,
    })
  }

  private async acquireWakeLock(): Promise<void> {
    if ('wakeLock' in navigator && !this.wakeLock) {
      this.wakeLock = await navigator.wakeLock.request('screen')
    }
  }

  private releaseWakeLock(): void {
    if (this.wakeLock) {
      this.wakeLock.release().catch(() => {})
      this.wakeLock = null
    }
  }
}
