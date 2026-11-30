/// <reference lib="webworker" />

// Tight, zero-allocation Midstate-Accelerated Double-SHA-256 CPU Worker
// Tracks exact live per-position leading-hex-zero hit counts (1..20)

const K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
])

interface StartMsg {
  type: 'start'
  workerId: number
  jobId: string
  midstate: Uint32Array
  tail0: number
  tail1: number
  tail2: number
  startNonce: number
  stride: number
  throttleMs: number
}

interface UpdateMsg {
  type: 'update_job'
  jobId: string
  midstate: Uint32Array
  tail0: number
  tail1: number
  tail2: number
  startNonce: number
  stride: number
}

interface ThrottleMsg {
  type: 'throttle'
  throttleMs: number
}

interface StopMsg {
  type: 'stop'
}

type InMessage = StartMsg | UpdateMsg | ThrottleMsg | StopMsg

let running = false
let workerId = 0
let jobId = ''
let m0 = 0, m1 = 0, m2 = 0, m3 = 0, m4 = 0, m5 = 0, m6 = 0, m7 = 0
let tail0 = 0, tail1 = 0, tail2 = 0
let nonce = 0
let stride = 1
let throttleMs = 0
let lastChunkStart = 0

const w1 = new Uint32Array(64)
const w2 = new Uint32Array(64)

function bswap32(x: number): number {
  return (
    ((x & 0xff) << 24) |
    ((x & 0xff00) << 8) |
    ((x >>> 8) & 0xff00) |
    ((x >>> 24) & 0xff)
  ) >>> 0
}

function runChunk(): void {
  if (!running) return

  const BATCH = 20000
  const startTime = performance.now()
  const prevStart = lastChunkStart > 0 ? lastChunkStart : startTime
  lastChunkStart = startTime

  w1[0] = tail0
  w1[1] = tail1
  w1[2] = tail2
  w1[4] = 0x80000000
  w1[5] = 0; w1[6] = 0; w1[7] = 0; w1[8] = 0; w1[9] = 0
  w1[10] = 0; w1[11] = 0; w1[12] = 0; w1[13] = 0; w1[14] = 0
  w1[15] = 0x00000280

  w2[8] = 0x80000000
  w2[9] = 0; w2[10] = 0; w2[11] = 0; w2[12] = 0; w2[13] = 0; w2[14] = 0
  w2[15] = 0x00000100

  let bestTop = 0xffffffff
  let bestMid = 0xffffffff
  let bestNonce = nonce >>> 0
  const rareNonces: number[] = []
  // Histogram for exact leading hex zeros 0..16
  const zeroHist = new Uint32Array(17)

  const curJobId = jobId
  let curNonce = nonce >>> 0
  const step = stride >>> 0

  for (let iter = 0; iter < BATCH; iter++) {
    w1[3] = bswap32(curNonce)

    for (let i = 16; i < 64; i++) {
      const w15 = w1[i - 15]
      const w2v = w1[i - 2]
      const s0 = ((w15 >>> 7) | (w15 << 25)) ^ ((w15 >>> 18) | (w15 << 14)) ^ (w15 >>> 3)
      const s1 = ((w2v >>> 17) | (w2v << 15)) ^ ((w2v >>> 19) | (w2v << 13)) ^ (w2v >>> 10)
      w1[i] = (w1[i - 16] + s0 + w1[i - 7] + s1) | 0
    }

    let a = m0, b = m1, c = m2, d = m3, e = m4, f = m5, g = m6, h = m7
    for (let i = 0; i < 64; i++) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7))
      const ch = (e & f) ^ (~e & g)
      const t1 = (h + S1 + ch + K[i] + w1[i]) | 0
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10))
      const maj = (a & b) ^ (a & c) ^ (b & c)
      const t2 = (S0 + maj) | 0

      h = g; g = f; f = e; e = (d + t1) | 0
      d = c; c = b; b = a; a = (t1 + t2) | 0
    }

    w2[0] = (m0 + a) >>> 0
    w2[1] = (m1 + b) >>> 0
    w2[2] = (m2 + c) >>> 0
    w2[3] = (m3 + d) >>> 0
    w2[4] = (m4 + e) >>> 0
    w2[5] = (m5 + f) >>> 0
    w2[6] = (m6 + g) >>> 0
    w2[7] = (m7 + h) >>> 0

    for (let i = 16; i < 64; i++) {
      const w15 = w2[i - 15]
      const w2v = w2[i - 2]
      const s0 = ((w15 >>> 7) | (w15 << 25)) ^ ((w15 >>> 18) | (w15 << 14)) ^ (w15 >>> 3)
      const s1 = ((w2v >>> 17) | (w2v << 15)) ^ ((w2v >>> 19) | (w2v << 13)) ^ (w2v >>> 10)
      w2[i] = (w2[i - 16] + s0 + w2[i - 7] + s1) | 0
    }

    a = 0x6a09e667; b = 0xbb67ae85; c = 0x3c6ef372; d = 0xa54ff53a
    e = 0x510e527f; f = 0x9b05688c; g = 0x1f83d9ab; h = 0x5be0cd19

    for (let i = 0; i < 64; i++) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7))
      const ch = (e & f) ^ (~e & g)
      const t1 = (h + S1 + ch + K[i] + w2[i]) | 0
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10))
      const maj = (a & b) ^ (a & c) ^ (b & c)
      const t2 = (S0 + maj) | 0

      h = g; g = f; f = e; e = (d + t1) | 0
      d = c; c = b; b = a; a = (t1 + t2) | 0
    }

    const h7 = (0x5be0cd19 + h) >>> 0
    const top = bswap32(h7)

    // Count exact leading hex zeros (0..16)
    let hexZeros = Math.clz32(top) >>> 2
    if (top === 0) {
      const h6z = (0x1f83d9ab + g) >>> 0
      const midz = bswap32(h6z)
      hexZeros = 8 + (Math.clz32(midz) >>> 2)
    }
    zeroHist[hexZeros]++

    if (top <= bestTop) {
      const h6 = (0x1f83d9ab + g) >>> 0
      const mid = bswap32(h6)
      if (top < bestTop || (top === bestTop && mid < bestMid)) {
        bestTop = top
        bestMid = mid
        bestNonce = curNonce
      }
      if (top < 0x00010000 && rareNonces.length < 16) {
        rareNonces.push(curNonce)
      }
    }

    curNonce = (curNonce + step) >>> 0
  }

  nonce = curNonce
  const endTime = performance.now()
  const elapsedMs = Math.max(0.1, endTime - startTime)
  const cycleMs = Math.max(elapsedMs, endTime - prevStart)
  const dutyCycle = Math.min(1, elapsedMs / cycleMs)

  self.postMessage({
    type: 'progress',
    workerId,
    jobId: curJobId,
    hashes: BATCH,
    elapsedMs,
    dutyCycle,
    bestNonce,
    bestTop,
    bestMid,
    rareNonces,
    zeroHist: Array.from(zeroHist),
  })

  if (running) {
    if (throttleMs > 0) {
      setTimeout(runChunk, throttleMs)
    } else {
      setTimeout(runChunk, 0)
    }
  }
}

self.onmessage = (ev: MessageEvent<InMessage>) => {
  const msg = ev.data
  if (msg.type === 'start') {
    workerId = msg.workerId
    jobId = msg.jobId
    m0 = msg.midstate[0]; m1 = msg.midstate[1]; m2 = msg.midstate[2]; m3 = msg.midstate[3]
    m4 = msg.midstate[4]; m5 = msg.midstate[5]; m6 = msg.midstate[6]; m7 = msg.midstate[7]
    tail0 = msg.tail0; tail1 = msg.tail1; tail2 = msg.tail2
    nonce = msg.startNonce >>> 0
    stride = Math.max(1, msg.stride >>> 0)
    throttleMs = Math.max(0, msg.throttleMs)
    if (!running) {
      running = true
      lastChunkStart = 0
      runChunk()
    }
  } else if (msg.type === 'update_job') {
    jobId = msg.jobId
    m0 = msg.midstate[0]; m1 = msg.midstate[1]; m2 = msg.midstate[2]; m3 = msg.midstate[3]
    m4 = msg.midstate[4]; m5 = msg.midstate[5]; m6 = msg.midstate[6]; m7 = msg.midstate[7]
    tail0 = msg.tail0; tail1 = msg.tail1; tail2 = msg.tail2
    nonce = msg.startNonce >>> 0
    stride = Math.max(1, msg.stride >>> 0)
  } else if (msg.type === 'throttle') {
    throttleMs = Math.max(0, msg.throttleMs)
  } else if (msg.type === 'stop') {
    running = false
  }
}
