import {
  GENESIS_BLOCK,
  buildGenesisHeader80,
  computeHeaderMidstate,
  type HeaderMidstate,
} from '../crypto/sha256d'

export type GpuIntensity = 'off' | 'low' | 'medium' | 'high' | 'max'

export interface GpuInfo {
  supported: boolean
  adapterName: string
  vendor: string
  architecture: string
}

export interface GpuBatchResult {
  hashes: number
  elapsedMs: number
  rareNonces: number[]
  sampleNonce: number
  zeroHist: number[] // exact leading hex zero counts for 0..16
}

const MAX_HITS = 64
const HIST_BINS = 17 // 0..16 hex zeros (hashes with >=16 zeros also appear in hits[])
const WORKGROUP_SIZE = 64

// W3C WebGPU spec buffer usage & map mode bitflags
const GPU_USAGE = {
  MAP_READ: 0x0001,
  COPY_SRC: 0x0004,
  COPY_DST: 0x0008,
  UNIFORM: 0x0040,
  STORAGE: 0x0080,
} as const
const GPU_MAP_READ = 0x0001

// Midstate-Accelerated Double-SHA-256 WGSL Shader with Workgroup-Level Exact Leading-Zero Histogram
const SHA256D_WGSL = /* wgsl */ `
struct Params {
  m0: u32, m1: u32, m2: u32, m3: u32,
  m4: u32, m5: u32, m6: u32, m7: u32,
  tail0: u32, tail1: u32, tail2: u32, startNonce: u32,
  itersPerThread: u32, topThreshold: u32, pad0: u32, pad1: u32,
};

struct Hit {
  nonce: u32,
  top: u32,
  mid: u32,
  pad: u32,
};

struct Output {
  hitCount: atomic<u32>,
  hist: array<atomic<u32>, ${HIST_BINS}>,
  hits: array<Hit, ${MAX_HITS}>,
};

@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var<storage, read_write> outBuf: Output;

var<workgroup> localHist: array<atomic<u32>, ${HIST_BINS}>;

const K: array<u32, 64> = array<u32, 64>(
  0x428a2f98u, 0x71374491u, 0xb5c0fbcfu, 0xe9b5dba5u, 0x3956c25bu, 0x59f111f1u, 0x923f82a4u, 0xab1c5ed5u,
  0xd807aa98u, 0x12835b01u, 0x243185beu, 0x550c7dc3u, 0x72be5d74u, 0x80deb1feu, 0x9bdc06a7u, 0xc19bf174u,
  0xe49b69c1u, 0xefbe4786u, 0x0fc19dc6u, 0x240ca1ccu, 0x2de92c6fu, 0x4a7484aau, 0x5cb0a9dcu, 0x76f988dau,
  0x983e5152u, 0xa831c66du, 0xb00327c8u, 0xbf597fc7u, 0xc6e00bf3u, 0xd5a79147u, 0x06ca6351u, 0x14292967u,
  0x27b70a85u, 0x2e1b2138u, 0x4d2c6dfcu, 0x53380d13u, 0x650a7354u, 0x766a0abbu, 0x81c2c92eu, 0x92722c85u,
  0xa2bfe8a1u, 0xa81a664bu, 0xc24b8b70u, 0xc76c51a3u, 0xd192e819u, 0xd6990624u, 0xf40e3585u, 0x106aa070u,
  0x19a4c116u, 0x1e376c08u, 0x2748774cu, 0x34b0bcb5u, 0x391c0cb3u, 0x4ed8aa4au, 0x5b9cca4fu, 0x682e6ff3u,
  0x748f82eeu, 0x78a5636fu, 0x84c87814u, 0x8cc70208u, 0x90befffau, 0xa4506cebu, 0xbef9a3f7u, 0xc67178f2u
);

fn rotr(x: u32, n: u32) -> u32 {
  return (x >> n) | (x << (32u - n));
}

fn bswap32(x: u32) -> u32 {
  return ((x & 0xffu) << 24u) |
         ((x & 0xff00u) << 8u) |
         ((x >> 8u) & 0xff00u) |
         ((x >> 24u) & 0xffu);
}

@compute @workgroup_size(${WORKGROUP_SIZE})
fn main(
  @builtin(global_invocation_id) gid: vec3<u32>,
  @builtin(local_invocation_index) lid: u32
) {
  if (lid < ${HIST_BINS}u) {
    atomicStore(&localHist[lid], 0u);
  }
  workgroupBarrier();

  let tid = gid.x;
  let baseNonce = params.startNonce + tid * params.itersPerThread;

  var w1: array<u32, 64>;
  var w2: array<u32, 64>;

  w1[0] = params.tail0;
  w1[1] = params.tail1;
  w1[2] = params.tail2;
  w1[4] = 0x80000000u;
  w1[5] = 0u; w1[6] = 0u; w1[7] = 0u; w1[8] = 0u; w1[9] = 0u;
  w1[10] = 0u; w1[11] = 0u; w1[12] = 0u; w1[13] = 0u; w1[14] = 0u;
  w1[15] = 0x00000280u;

  w2[8] = 0x80000000u;
  w2[9] = 0u; w2[10] = 0u; w2[11] = 0u; w2[12] = 0u; w2[13] = 0u; w2[14] = 0u;
  w2[15] = 0x00000100u;

  for (var iter: u32 = 0u; iter < params.itersPerThread; iter = iter + 1u) {
    let curNonce = baseNonce + iter;
    w1[3] = bswap32(curNonce);

    for (var i: u32 = 16u; i < 64u; i = i + 1u) {
      let x15 = w1[i - 15u];
      let x2 = w1[i - 2u];
      let s0 = rotr(x15, 7u) ^ rotr(x15, 18u) ^ (x15 >> 3u);
      let s1 = rotr(x2, 17u) ^ rotr(x2, 19u) ^ (x2 >> 10u);
      w1[i] = w1[i - 16u] + s0 + w1[i - 7u] + s1;
    }

    var a = params.m0; var b = params.m1; var c = params.m2; var d = params.m3;
    var e = params.m4; var f = params.m5; var g = params.m6; var h = params.m7;

    for (var i: u32 = 0u; i < 64u; i = i + 1u) {
      let S1 = rotr(e, 6u) ^ rotr(e, 11u) ^ rotr(e, 25u);
      let ch = (e & f) ^ ((~e) & g);
      let t1 = h + S1 + ch + K[i] + w1[i];
      let S0 = rotr(a, 2u) ^ rotr(a, 13u) ^ rotr(a, 22u);
      let maj = (a & b) ^ (a & c) ^ (b & c);
      let t2 = S0 + maj;

      h = g; g = f; f = e; e = d + t1;
      d = c; c = b; b = a; a = t1 + t2;
    }

    w2[0] = params.m0 + a;
    w2[1] = params.m1 + b;
    w2[2] = params.m2 + c;
    w2[3] = params.m3 + d;
    w2[4] = params.m4 + e;
    w2[5] = params.m5 + f;
    w2[6] = params.m6 + g;
    w2[7] = params.m7 + h;

    for (var i: u32 = 16u; i < 64u; i = i + 1u) {
      let x15 = w2[i - 15u];
      let x2 = w2[i - 2u];
      let s0 = rotr(x15, 7u) ^ rotr(x15, 18u) ^ (x15 >> 3u);
      let s1 = rotr(x2, 17u) ^ rotr(x2, 19u) ^ (x2 >> 10u);
      w2[i] = w2[i - 16u] + s0 + w2[i - 7u] + s1;
    }

    a = 0x6a09e667u; b = 0xbb67ae85u; c = 0x3c6ef372u; d = 0xa54ff53au;
    e = 0x510e527fu; f = 0x9b05688cu; g = 0x1f83d9abu; h = 0x5be0cd19u;

    for (var i: u32 = 0u; i < 64u; i = i + 1u) {
      let S1 = rotr(e, 6u) ^ rotr(e, 11u) ^ rotr(e, 25u);
      let ch = (e & f) ^ ((~e) & g);
      let t1 = h + S1 + ch + K[i] + w2[i];
      let S0 = rotr(a, 2u) ^ rotr(a, 13u) ^ rotr(a, 22u);
      let maj = (a & b) ^ (a & c) ^ (b & c);
      let t2 = S0 + maj;

      h = g; g = f; f = e; e = d + t1;
      d = c; c = b; b = a; a = t1 + t2;
    }

    let top = bswap32(0x5be0cd19u + h);
    var hexZeros = countLeadingZeros(top) >> 2u;
    if (top == 0u) {
      let midz = bswap32(0x1f83d9abu + g);
      hexZeros = min(${HIST_BINS - 1}u, 8u + (countLeadingZeros(midz) >> 2u));
    }
    atomicAdd(&localHist[hexZeros], 1u);

    if (top < params.topThreshold) {
      let idx = atomicAdd(&outBuf.hitCount, 1u);
      if (idx < ${MAX_HITS}u) {
        outBuf.hits[idx].nonce = curNonce;
        outBuf.hits[idx].top = top;
        outBuf.hits[idx].mid = bswap32(0x1f83d9abu + g);
        outBuf.hits[idx].pad = 0u;
      }
    }
  }

  workgroupBarrier();
  if (lid < ${HIST_BINS}u) {
    let c = atomicLoad(&localHist[lid]);
    if (c > 0u) {
      atomicAdd(&outBuf.hist[lid], c);
    }
  }
}
`

export async function probeWebGpu(): Promise<GpuInfo> {
  if (typeof navigator === 'undefined' || !navigator.gpu) {
    return { supported: false, adapterName: 'WebGPU Unavailable', vendor: '', architecture: '' }
  }
  try {
    const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' })
    if (!adapter) {
      return { supported: false, adapterName: 'No GPU Adapter', vendor: '', architecture: '' }
    }
    const info = adapter.info ?? {}
    const name =
      info.description ||
      [info.vendor, info.architecture, info.device].filter(Boolean).join(' ') ||
      'WebGPU Compute Adapter'
    return {
      supported: true,
      adapterName: name,
      vendor: info.vendor ?? '',
      architecture: info.architecture ?? '',
    }
  } catch {
    return { supported: false, adapterName: 'WebGPU Blocked', vendor: '', architecture: '' }
  }
}

const INTENSITY_CONFIG: Record<
  Exclude<GpuIntensity, 'off'>,
  { workgroups: number; itersPerThread: number; pauseMs: number; threshold: number }
> = {
  // Tuned for smooth 60fps UI while delivering authentic graduated real GPU duty cycles
  low: { workgroups: 1024, itersPerThread: 8, pauseMs: 14, threshold: 0x00020000 },
  medium: { workgroups: 2048, itersPerThread: 8, pauseMs: 6, threshold: 0x00010000 },
  high: { workgroups: 3072, itersPerThread: 10, pauseMs: 3, threshold: 0x00004000 },
  max: { workgroups: 4096, itersPerThread: 12, pauseMs: 0, threshold: 0x00002000 },
}

export class WebGpuMiner {
  private device: GPUDevice | null = null
  private pipeline: GPUComputePipeline | null = null
  private paramsBuf: GPUBuffer | null = null
  private outputBuf: GPUBuffer | null = null
  private readbackBuf: GPUBuffer | null = null
  private bindGroup: GPUBindGroup | null = null
  // hitCount (1 u32) + hist (17 u32) + hits (64 * 4 u32) = 18*4 + 64*16
  private headerWords = 1 + HIST_BINS
  private outputSize = (1 + HIST_BINS) * 4 + MAX_HITS * 16
  private initialized = false
  private zeroHeader = new Uint32Array(1 + HIST_BINS)

  async init(): Promise<boolean> {
    if (this.initialized && this.device) return true
    if (typeof navigator === 'undefined' || !navigator.gpu) return false
    const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' })
    if (!adapter) return false

    const device = await adapter.requestDevice()
    const shaderModule = device.createShaderModule({ code: SHA256D_WGSL })
    const pipeline = device.createComputePipeline({
      layout: 'auto',
      compute: { module: shaderModule, entryPoint: 'main' },
    })

    const paramsBuf = device.createBuffer({
      size: 64,
      usage: GPU_USAGE.UNIFORM | GPU_USAGE.COPY_DST,
    })
    const outputBuf = device.createBuffer({
      size: this.outputSize,
      usage: GPU_USAGE.STORAGE | GPU_USAGE.COPY_SRC | GPU_USAGE.COPY_DST,
    })
    const readbackBuf = device.createBuffer({
      size: this.outputSize,
      usage: GPU_USAGE.MAP_READ | GPU_USAGE.COPY_DST,
    })
    const bindGroup = device.createBindGroup({
      layout: pipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: paramsBuf } },
        { binding: 1, resource: { buffer: outputBuf } },
      ],
    })

    this.device = device
    this.pipeline = pipeline
    this.paramsBuf = paramsBuf
    this.outputBuf = outputBuf
    this.readbackBuf = readbackBuf
    this.bindGroup = bindGroup
    this.initialized = true
    return true
  }

  async runBatch(
    mid: HeaderMidstate,
    startNonce: number,
    intensity: Exclude<GpuIntensity, 'off'>,
  ): Promise<GpuBatchResult> {
    if (!this.device || !this.pipeline || !this.paramsBuf || !this.outputBuf || !this.readbackBuf || !this.bindGroup) {
      throw new Error('WebGPU miner not initialized')
    }

    const cfg = INTENSITY_CONFIG[intensity]
    const totalHashes = cfg.workgroups * WORKGROUP_SIZE * cfg.itersPerThread

    const paramsData = new Uint32Array([
      mid.midstate[0], mid.midstate[1], mid.midstate[2], mid.midstate[3],
      mid.midstate[4], mid.midstate[5], mid.midstate[6], mid.midstate[7],
      mid.tail0, mid.tail1, mid.tail2, startNonce >>> 0,
      cfg.itersPerThread, cfg.threshold, 0, 0,
    ])

    const t0 = performance.now()
    this.device.queue.writeBuffer(this.paramsBuf, 0, paramsData)
    this.device.queue.writeBuffer(this.outputBuf, 0, this.zeroHeader)

    const encoder = this.device.createCommandEncoder()
    const pass = encoder.beginComputePass()
    pass.setPipeline(this.pipeline)
    pass.setBindGroup(0, this.bindGroup)
    pass.dispatchWorkgroups(cfg.workgroups)
    pass.end()
    encoder.copyBufferToBuffer(this.outputBuf, 0, this.readbackBuf, 0, this.outputSize)
    this.device.queue.submit([encoder.finish()])

    await this.readbackBuf.mapAsync(GPU_MAP_READ)
    const mapped = new Uint32Array(this.readbackBuf.getMappedRange())
    const hitCount = Math.min(mapped[0], MAX_HITS)
    const zeroHist = new Array<number>(HIST_BINS)
    for (let i = 0; i < HIST_BINS; i++) {
      zeroHist[i] = mapped[1 + i] >>> 0
    }
    const rareNonces: number[] = []
    for (let i = 0; i < hitCount; i++) {
      const base = this.headerWords + i * 4
      rareNonces.push(mapped[base] >>> 0)
    }
    this.readbackBuf.unmap()

    const elapsedMs = Math.max(0.1, performance.now() - t0)
    return {
      hashes: totalHashes,
      elapsedMs,
      rareNonces,
      sampleNonce: (startNonce + (totalHashes >>> 1)) >>> 0,
      zeroHist,
    }
  }

  async verifyGenesisBlock(): Promise<boolean> {
    let testParams: GPUBuffer | null = null
    let testOutput: GPUBuffer | null = null
    let testReadback: GPUBuffer | null = null
    try {
      const ok = await this.init()
      if (!ok || !this.device || !this.pipeline) return false
      const device = this.device
      const genesisHeader = buildGenesisHeader80()
      const mid = computeHeaderMidstate(genesisHeader)
      const startNonce = (GENESIS_BLOCK.nonce - 17) >>> 0

      testParams = device.createBuffer({
        size: 64,
        usage: GPU_USAGE.UNIFORM | GPU_USAGE.COPY_DST,
      })
      testOutput = device.createBuffer({
        size: this.outputSize,
        usage: GPU_USAGE.STORAGE | GPU_USAGE.COPY_SRC | GPU_USAGE.COPY_DST,
      })
      testReadback = device.createBuffer({
        size: this.outputSize,
        usage: GPU_USAGE.MAP_READ | GPU_USAGE.COPY_DST,
      })
      const testBindGroup = device.createBindGroup({
        layout: this.pipeline.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: { buffer: testParams } },
          { binding: 1, resource: { buffer: testOutput } },
        ],
      })

      const paramsData = new Uint32Array([
        mid.midstate[0], mid.midstate[1], mid.midstate[2], mid.midstate[3],
        mid.midstate[4], mid.midstate[5], mid.midstate[6], mid.midstate[7],
        mid.tail0, mid.tail1, mid.tail2, startNonce,
        1, 0x00000001, 0, 0,
      ])

      device.queue.writeBuffer(testParams, 0, paramsData)
      device.queue.writeBuffer(testOutput, 0, this.zeroHeader)

      const encoder = device.createCommandEncoder()
      const pass = encoder.beginComputePass()
      pass.setPipeline(this.pipeline)
      pass.setBindGroup(0, testBindGroup)
      pass.dispatchWorkgroups(1)
      pass.end()
      encoder.copyBufferToBuffer(testOutput, 0, testReadback, 0, this.outputSize)
      device.queue.submit([encoder.finish()])

      await testReadback.mapAsync(GPU_MAP_READ)
      const mapped = new Uint32Array(testReadback.getMappedRange())
      const hitCount = Math.min(mapped[0], MAX_HITS)
      let matched = false
      for (let i = 0; i < hitCount; i++) {
        const base = this.headerWords + i * 4
        const foundNonce = mapped[base] >>> 0
        const foundTop = mapped[base + 1] >>> 0
        const foundMid = mapped[base + 2] >>> 0
        if (foundNonce === GENESIS_BLOCK.nonce && foundTop === 0 && foundMid === 0x0019d668) {
          matched = true
          break
        }
      }
      testReadback.unmap()
      return matched
    } catch {
      return false
    } finally {
      testParams?.destroy()
      testOutput?.destroy()
      testReadback?.destroy()
    }
  }

  getPauseMs(intensity: Exclude<GpuIntensity, 'off'>): number {
    return INTENSITY_CONFIG[intensity].pauseMs
  }

  destroy(): void {
    this.paramsBuf?.destroy()
    this.outputBuf?.destroy()
    this.readbackBuf?.destroy()
    this.device?.destroy()
    this.device = null
    this.pipeline = null
    this.initialized = false
  }
}
