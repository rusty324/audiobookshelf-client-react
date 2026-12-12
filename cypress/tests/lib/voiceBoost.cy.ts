import { createVoiceBoostChain, normalizeVoiceBoostLevel, VoiceBoost, type VoiceBoostContext, type VoiceBoostLevel } from '@/lib/player/voiceBoost'

// ---------------------------------------------------------------------------
// Routing, with a fake context that records connections
// ---------------------------------------------------------------------------

interface FakeNode {
  outputs: unknown[]
  connect: (target: unknown) => void
  disconnect: () => void
  [key: string]: unknown
}

function fakeNode(extra: Record<string, unknown> = {}): FakeNode {
  return {
    outputs: [],
    ...extra,
    connect(target: unknown) {
      this.outputs.push(target)
    },
    disconnect() {
      this.outputs = []
    }
  }
}

function fakeParam() {
  return {
    value: 0,
    setValueAtTime(v: number) {
      this.value = v
    }
  }
}

function fakeContext() {
  const ctx = {
    state: 'suspended' as AudioContextState,
    currentTime: 0,
    resumes: 0,
    sources: 0,
    destination: fakeNode(),
    resume() {
      ctx.resumes++
      ctx.state = 'running'
      return Promise.resolve()
    },
    createMediaElementSource() {
      ctx.sources++
      return fakeNode()
    },
    createBiquadFilter: () => fakeNode({ type: '', frequency: fakeParam(), Q: fakeParam(), gain: fakeParam() }),
    createDynamicsCompressor: () => fakeNode({ threshold: fakeParam(), knee: fakeParam(), ratio: fakeParam(), attack: fakeParam(), release: fakeParam() }),
    createGain: () => fakeNode({ gain: fakeParam() })
  }
  return ctx
}

function makeBoost() {
  const ctx = fakeContext()
  const boost = new VoiceBoost(document.createElement('audio'), { getContext: () => ctx as unknown as VoiceBoostContext })
  // Internals, for checking where the element is routed
  const internals = boost as unknown as { source: FakeNode | null; chain: { input: unknown } | null }
  return { ctx, boost, internals }
}

describe('VoiceBoost routing', () => {
  it('accepts only off, light and strong', () => {
    expect(normalizeVoiceBoostLevel('strong')).to.equal('strong')
    expect(normalizeVoiceBoostLevel('loud')).to.equal('off')
    expect(normalizeVoiceBoostLevel(undefined)).to.equal('off')
  })

  it('leaves the audio element alone while it is off', () => {
    const { ctx, boost } = makeBoost()
    boost.setLevel('off')
    expect(boost.isRouted).to.equal(false)
    expect(ctx.sources).to.equal(0)
  })

  it('routes through the chain when turned on, and resumes the context', () => {
    const { ctx, boost, internals } = makeBoost()
    boost.setLevel('light')
    expect(internals.source!.outputs).to.deep.equal([internals.chain!.input])
    expect(ctx.resumes).to.equal(1)
  })

  it('bypasses the chain when turned off again, without routing the element twice', () => {
    const { ctx, boost, internals } = makeBoost()
    boost.setLevel('strong')
    boost.setLevel('off')
    expect(internals.source!.outputs).to.deep.equal([ctx.destination])
    boost.setLevel('light')
    expect(internals.source!.outputs).to.deep.equal([internals.chain!.input])
    expect(ctx.sources).to.equal(1)
  })

  it('does not reconnect when the level is set again unchanged, but resumes', () => {
    const { ctx, boost, internals } = makeBoost()
    boost.setLevel('light')
    const before = internals.source!.outputs
    ctx.state = 'suspended'
    boost.setLevel('light')
    expect(internals.source!.outputs).to.equal(before)
    expect(ctx.resumes).to.equal(2)
  })

  it('does nothing where Web Audio is missing', () => {
    const boost = new VoiceBoost(document.createElement('audio'), { getContext: () => null })
    boost.setLevel('strong')
    expect(boost.isRouted).to.equal(false)
  })
})

// ---------------------------------------------------------------------------
// Sound, rendered through the real Web Audio chain (offline, no speakers needed)
// ---------------------------------------------------------------------------

const RATE = 44100
const SEGMENT = 3 // seconds per level: quiet, loud, full scale
const LEVELS_DB = [-30, -8, 0]

function speechLikeBuffer(ctx: BaseAudioContext): AudioBuffer {
  const n = RATE * SEGMENT * LEVELS_DB.length
  const buffer = ctx.createBuffer(1, n, RATE)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < n; i++) {
    const t = i / RATE
    const level = Math.pow(10, LEVELS_DB[Math.floor(t / SEGMENT)] / 20)
    // Harmonics of a 150 Hz voice, 4 syllables a second, plus 50 Hz hum
    let v = 0
    for (let h = 1; h <= 25; h++) v += Math.sin(2 * Math.PI * 150 * h * t) / h
    v *= 0.5 + 0.5 * Math.sin(2 * Math.PI * 4 * t)
    v = v / 1.6 + 0.15 * Math.sin(2 * Math.PI * 50 * t)
    data[i] = Math.max(-1, Math.min(1, v * level))
  }
  return buffer
}

interface SegmentStats {
  rmsDb: number
  peak: number
}

async function render(level: VoiceBoostLevel): Promise<SegmentStats[]> {
  const n = RATE * SEGMENT * LEVELS_DB.length
  const ctx = new OfflineAudioContext(1, n, RATE)
  const source = ctx.createBufferSource()
  source.buffer = speechLikeBuffer(ctx)
  if (level === 'off') {
    source.connect(ctx.destination)
  } else {
    const chain = createVoiceBoostChain(ctx)
    chain.apply(level)
    source.connect(chain.input)
    chain.output.connect(ctx.destination)
  }
  source.start()
  const out = (await ctx.startRendering()).getChannelData(0)
  // Loudness and peak per segment, skipping its first second so the compressor has settled
  return LEVELS_DB.map((_, s) => {
    let sum = 0
    let peak = 0
    let count = 0
    for (let i = RATE * (s * SEGMENT + 1); i < RATE * (s + 1) * SEGMENT; i++) {
      sum += out[i] * out[i]
      peak = Math.max(peak, Math.abs(out[i]))
      count++
    }
    return { rmsDb: 10 * Math.log10(sum / count), peak }
  })
}

describe('VoiceBoost sound', () => {
  let results: Record<VoiceBoostLevel, SegmentStats[]>

  before(() => {
    return Promise.all([render('off'), render('light'), render('strong')]).then(([off, light, strong]) => {
      results = { off, light, strong }
    })
  })

  it('makes quiet speech louder, Strong more than Light', () => {
    expect(results.light[0].rmsDb - results.off[0].rmsDb).to.be.greaterThan(8)
    expect(results.strong[0].rmsDb - results.light[0].rmsDb).to.be.greaterThan(3)
  })

  it('narrows the gap between quiet and loud passages', () => {
    const gap = (r: SegmentStats[]) => r[1].rmsDb - r[0].rmsDb
    expect(gap(results.off)).to.be.closeTo(22, 1)
    expect(gap(results.light)).to.be.lessThan(14)
    expect(gap(results.strong)).to.be.lessThan(gap(results.light))
  })

  it('does not make loud speech much louder', () => {
    for (const level of ['light', 'strong'] as const) {
      expect(results[level][1].rmsDb - results.off[1].rmsDb).to.be.within(-3, 4)
    }
  })

  it('never clips, even for a full-scale input', () => {
    for (const level of ['light', 'strong'] as const) {
      for (const segment of results[level]) expect(segment.peak).to.be.lessThan(0.95)
    }
  })
})
