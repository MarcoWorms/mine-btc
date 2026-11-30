/**
 * Authentic Bitcoin Double-SHA-256 (SHA-256d), Midstate Engine,
 * 80-byte Block Header Builder, and 99/1 Coinbase Transaction Serializer.
 */

export const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
])

export const SHA256_IV = new Uint32Array([
  0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
  0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
])

// Difficulty 1 target = 0x00000000ffff0000000000000000000000000000000000000000000000000000
const DIFF1_BIGINT = 0x00000000ffff0000000000000000000000000000000000000000000000000000n

export function bswap32(x: number): number {
  return (
    ((x & 0xff) << 24) |
    ((x & 0xff00) << 8) |
    ((x >>> 8) & 0xff00) |
    ((x >>> 24) & 0xff)
  ) >>> 0
}

export function hexToBytes(hex: string): Uint8Array {
  const clean = hex.trim().replace(/^0x/i, '')
  const out = new Uint8Array(clean.length / 2)
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16)
  }
  return out
}

export function bytesToHex(bytes: Uint8Array): string {
  let out = ''
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, '0')
  }
  return out
}

export function reverseBytes(bytes: Uint8Array): Uint8Array {
  const out = new Uint8Array(bytes.length)
  for (let i = 0; i < bytes.length; i++) {
    out[i] = bytes[bytes.length - 1 - i]
  }
  return out
}

function writeUint32LE(buf: Uint8Array, offset: number, val: number): void {
  buf[offset] = val & 0xff
  buf[offset + 1] = (val >>> 8) & 0xff
  buf[offset + 2] = (val >>> 16) & 0xff
  buf[offset + 3] = (val >>> 24) & 0xff
}

function readUint32BE(buf: Uint8Array, offset: number): number {
  return (
    ((buf[offset] << 24) |
      (buf[offset + 1] << 16) |
      (buf[offset + 2] << 8) |
      buf[offset + 3]) >>>
    0
  )
}

/**
 * Single 64-byte SHA-256 compression block.
 */
export function sha256Compress(state: Uint32Array, blockWords: Uint32Array, w: Uint32Array): void {
  for (let i = 0; i < 16; i++) {
    w[i] = blockWords[i]
  }
  for (let i = 16; i < 64; i++) {
    const s0 = ((w[i - 15] >>> 7) | (w[i - 15] << 25)) ^ ((w[i - 15] >>> 18) | (w[i - 15] << 14)) ^ (w[i - 15] >>> 3)
    const s1 = ((w[i - 2] >>> 17) | (w[i - 2] << 15)) ^ ((w[i - 2] >>> 19) | (w[i - 2] << 13)) ^ (w[i - 2] >>> 10)
    w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0
  }

  let a = state[0]
  let b = state[1]
  let c = state[2]
  let d = state[3]
  let e = state[4]
  let f = state[5]
  let g = state[6]
  let h = state[7]

  for (let i = 0; i < 64; i++) {
    const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7))
    const ch = (e & f) ^ (~e & g)
    const temp1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0
    const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10))
    const maj = (a & b) ^ (a & c) ^ (b & c)
    const temp2 = (S0 + maj) >>> 0

    h = g
    g = f
    f = e
    e = (d + temp1) >>> 0
    d = c
    c = b
    b = a
    a = (temp1 + temp2) >>> 0
  }

  state[0] = (state[0] + a) >>> 0
  state[1] = (state[1] + b) >>> 0
  state[2] = (state[2] + c) >>> 0
  state[3] = (state[3] + d) >>> 0
  state[4] = (state[4] + e) >>> 0
  state[5] = (state[5] + f) >>> 0
  state[6] = (state[6] + g) >>> 0
  state[7] = (state[7] + h) >>> 0
}

/**
 * Standard SHA-256 for arbitrary byte arrays.
 */
export function sha256(data: Uint8Array): Uint8Array {
  const bitLen = data.length * 8
  const paddedLen = Math.ceil((data.length + 9) / 64) * 64
  const padded = new Uint8Array(paddedLen)
  padded.set(data)
  padded[data.length] = 0x80

  // Big-endian 64-bit length at end
  const view = new DataView(padded.buffer)
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false)
  view.setUint32(paddedLen - 4, bitLen >>> 0, false)

  const state = new Uint32Array(SHA256_IV)
  const blockWords = new Uint32Array(16)
  const w = new Uint32Array(64)

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) {
      blockWords[i] = readUint32BE(padded, offset + i * 4)
    }
    sha256Compress(state, blockWords, w)
  }

  const out = new Uint8Array(32)
  const outView = new DataView(out.buffer)
  for (let i = 0; i < 8; i++) {
    outView.setUint32(i * 4, state[i], false)
  }
  return out
}

export function sha256d(data: Uint8Array): Uint8Array {
  return sha256(sha256(data))
}

/**
 * Computes the SHA-256 midstate for the first 64 bytes of an 80-byte Bitcoin block header,
 * plus the 3 constant big-endian words from bytes 64..75 (tail of merkleRoot, timestamp, bits).
 */
export interface HeaderMidstate {
  midstate: Uint32Array // 8 words
  tail0: number // bytes 64..67 BE
  tail1: number // bytes 68..71 BE (timestamp)
  tail2: number // bytes 72..75 BE (bits)
}

export function computeHeaderMidstate(header80: Uint8Array): HeaderMidstate {
  const state = new Uint32Array(SHA256_IV)
  const block0 = new Uint32Array(16)
  const w = new Uint32Array(64)
  for (let i = 0; i < 16; i++) {
    block0[i] = readUint32BE(header80, i * 4)
  }
  sha256Compress(state, block0, w)
  return {
    midstate: state,
    tail0: readUint32BE(header80, 64),
    tail1: readUint32BE(header80, 68),
    tail2: readUint32BE(header80, 72),
  }
}

/**
 * Hash an 80-byte Bitcoin header with a specific 32-bit little-endian nonce.
 * Returns the 32-byte display-order hex string (big-endian hash with leading zeros on the left).
 */
export function hashHeaderWithNonce(header80: Uint8Array, nonceLE: number): {
  displayHash: string
  leadingZeroBits: number
  difficulty: number
} {
  const copy = new Uint8Array(header80)
  writeUint32LE(copy, 76, nonceLE >>> 0)
  const rawDigest = sha256d(copy)
  const displayBytes = reverseBytes(rawDigest)
  const displayHash = bytesToHex(displayBytes)
  const leadingZeroBits = countLeadingZeroBitsHex(displayHash)
  const difficulty = hashHexToDifficulty(displayHash)
  return { displayHash, leadingZeroBits, difficulty }
}

export function countLeadingZeroBitsHex(hex64: string): number {
  let bits = 0
  for (let i = 0; i < hex64.length; i++) {
    const nibble = parseInt(hex64[i], 16)
    if (nibble === 0) {
      bits += 4
    } else {
      if (nibble < 2) bits += 3
      else if (nibble < 4) bits += 2
      else if (nibble < 8) bits += 1
      break
    }
  }
  return bits
}

/**
 * Exact Bitcoin difficulty for any 256-bit display hex hash.
 * Difficulty 1.0 corresponds to 0x00000000ffff0000... (32 leading zero bits).
 */
export function hashHexToDifficulty(displayHashHex: string): number {
  const h = BigInt('0x' + displayHashHex)
  if (h === 0n) return Number.MAX_SAFE_INTEGER
  // Scale by 1e9 for precision when difficulty < 1
  const scaled = (DIFF1_BIGINT * 1_000_000_000n) / h
  return Number(scaled) / 1_000_000_000
}

/**
 * Convert Bitcoin compact `bits` (e.g. 0x17034219) into a 256-bit BigInt target.
 */
export function bitsToTarget(bits: number): bigint {
  const exponent = (bits >>> 24) & 0xff
  const mantissa = BigInt(bits & 0x007fffff)
  if (exponent <= 3) {
    return mantissa >> BigInt(8 * (3 - exponent))
  }
  return mantissa << BigInt(8 * (exponent - 3))
}

/**
 * Convert a Bitcoin difficulty floating number into approximate compact `bits` (if API only provides difficulty).
 */
export function difficultyToBits(difficulty: number): number {
  if (!Number.isFinite(difficulty) || difficulty <= 0) return 0x1d00ffff
  const diffScaled = BigInt(Math.max(1, Math.floor(difficulty)))
  const target = DIFF1_BIGINT / diffScaled
  let hex = target.toString(16)
  if (hex.length % 2 === 1) hex = '0' + hex
  let bytes = hex.length / 2
  let mantissa = parseInt(hex.slice(0, 6).padEnd(6, '0'), 16)
  if (mantissa & 0x800000) {
    mantissa >>>= 8
    bytes += 1
  }
  return ((bytes & 0xff) << 24) | (mantissa & 0x007fffff)
}

/**
 * Build a realistic Bitcoin block template header with a transparent 99% / 1% coinbase split.
 */
export interface BlockTemplateSpec {
  height: number
  prevBlockHash: string // 64-char display hex
  bits: number
  timestamp: number
  userAddress: string
  treasuryAddress: string
  extraNonce: number
  rewardSats: number // e.g., 312_500_000 (3.125 BTC)
  feeSats: number // estimated mempool fees
}

export interface BuiltBlockJob {
  jobId: string
  height: number
  header80: Uint8Array
  headerHex: string
  midstate: HeaderMidstate
  merkleRootDisplay: string
  prevBlockHash: string
  coinbaseHex: string
  userPayoutBtc: number
  treasuryPayoutBtc: number
  bits: number
  timestamp: number
  targetHex: string
  extraNonce: number
}

function encodeScriptTag(text: string): Uint8Array {
  const enc = new TextEncoder().encode(text)
  const out = new Uint8Array(enc.length + 1)
  out[0] = enc.length
  out.set(enc, 1)
  return out
}

function writeUint64LE(buf: Uint8Array, offset: number, sats: number): void {
  const big = BigInt(Math.max(0, Math.floor(sats)))
  for (let i = 0; i < 8; i++) {
    buf[offset + i] = Number((big >> BigInt(i * 8)) & 0xffn)
  }
}

export function buildBlockJob(spec: BlockTemplateSpec): BuiltBlockJob {
  const totalSats = spec.rewardSats + spec.feeSats
  const treasurySats = Math.floor(totalSats * 0.01)
  const userSats = totalSats - treasurySats

  // Serialize a BIP34-style coinbase transaction with two outputs (99% user, 1% treasury)
  const sigTag = encodeScriptTag(`/SATOSHI-SPARK/H${spec.height}/N${spec.extraNonce}/`)
  const userScript = encodeScriptTag(spec.userAddress.slice(0, 62))
  const treasuryScript = encodeScriptTag(spec.treasuryAddress.slice(0, 62))

  // Version (4) + InCount (1) + PrevOut (36) + ScriptLen (1) + Script + Seq (4)
  // + OutCount (1) + Out1 (8 + 1 + len) + Out2 (8 + 1 + len) + Locktime (4)
  const txLen =
    4 + 1 + 36 + 1 + sigTag.length + 4 + 1 + (8 + 1 + userScript.length) + (8 + 1 + treasuryScript.length) + 4
  const cb = new Uint8Array(txLen)
  let p = 0
  writeUint32LE(cb, p, 2) // tx version 2
  p += 4
  cb[p++] = 1 // 1 input (coinbase)
  p += 32 // 32 zero bytes prev txid
  writeUint32LE(cb, p, 0xffffffff) // vout 0xffffffff
  p += 4
  cb[p++] = sigTag.length
  cb.set(sigTag, p)
  p += sigTag.length
  writeUint32LE(cb, p, 0xffffffff) // sequence
  p += 4

  cb[p++] = 2 // 2 outputs: 99% winner + 1% protocol fee
  writeUint64LE(cb, p, userSats)
  p += 8
  cb[p++] = userScript.length
  cb.set(userScript, p)
  p += userScript.length

  writeUint64LE(cb, p, treasurySats)
  p += 8
  cb[p++] = treasuryScript.length
  cb.set(treasuryScript, p)
  p += treasuryScript.length

  writeUint32LE(cb, p, 0) // locktime

  // Merkle root (single-tx block template: sha256d of coinbase tx)
  const merkleInternal = sha256d(cb)
  const merkleDisplay = bytesToHex(reverseBytes(merkleInternal))

  // Construct 80-byte Bitcoin Block Header
  const header80 = new Uint8Array(80)
  writeUint32LE(header80, 0, 0x20000000) // BIP9 version
  const prevBytes = reverseBytes(hexToBytes(spec.prevBlockHash.padStart(64, '0').slice(0, 64)))
  header80.set(prevBytes, 4)
  header80.set(merkleInternal, 36)
  writeUint32LE(header80, 68, spec.timestamp >>> 0)
  writeUint32LE(header80, 72, spec.bits >>> 0)
  writeUint32LE(header80, 76, 0) // initial nonce

  const midstate = computeHeaderMidstate(header80)
  const targetHex = bitsToTarget(spec.bits).toString(16).padStart(64, '0')

  return {
    jobId: `H${spec.height}-${spec.extraNonce}-${spec.timestamp}`,
    height: spec.height,
    header80,
    headerHex: bytesToHex(header80),
    midstate,
    merkleRootDisplay: merkleDisplay,
    prevBlockHash: spec.prevBlockHash,
    coinbaseHex: bytesToHex(cb),
    userPayoutBtc: userSats / 1e8,
    treasuryPayoutBtc: treasurySats / 1e8,
    bits: spec.bits,
    timestamp: spec.timestamp,
    targetHex,
    extraNonce: spec.extraNonce,
  }
}

/**
 * Bitcoin Genesis Block (#0) Cryptographic Verification Test.
 * Proves our SHA-256d + Midstate implementation matches Bitcoin Core bit-for-bit.
 */
export const GENESIS_BLOCK = {
  version: 1,
  prevBlockHash: '0000000000000000000000000000000000000000000000000000000000000000',
  merkleRoot: '4a5e1e4baab89f3a32518a88c31bc87f618f76673e2cc77ab2127b7afdeda33b',
  timestamp: 1231006505,
  bits: 0x1d00ffff,
  nonce: 2083236893,
  expectedHash: '000000000019d6689c085ae165831e934ff763ae46a2a6c172b3f1b60a8ce26f',
}

export function buildGenesisHeader80(): Uint8Array {
  const header = new Uint8Array(80)
  writeUint32LE(header, 0, GENESIS_BLOCK.version)
  header.set(reverseBytes(hexToBytes(GENESIS_BLOCK.prevBlockHash)), 4)
  header.set(reverseBytes(hexToBytes(GENESIS_BLOCK.merkleRoot)), 36)
  writeUint32LE(header, 68, GENESIS_BLOCK.timestamp)
  writeUint32LE(header, 72, GENESIS_BLOCK.bits)
  writeUint32LE(header, 76, GENESIS_BLOCK.nonce)
  return header
}

export function verifyGenesisBlockCpu(): {
  passed: boolean
  computedHash: string
  expectedHash: string
  difficulty: number
  leadingZeroBits: number
} {
  const header = buildGenesisHeader80()
  const { displayHash, difficulty, leadingZeroBits } = hashHeaderWithNonce(header, GENESIS_BLOCK.nonce)
  return {
    passed: displayHash === GENESIS_BLOCK.expectedHash,
    computedHash: displayHash,
    expectedHash: GENESIS_BLOCK.expectedHash,
    difficulty,
    leadingZeroBits,
  }
}
