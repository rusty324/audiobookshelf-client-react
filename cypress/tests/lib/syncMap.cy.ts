import { audioMsToPosition, hasTimedFragments, positionToAudioMs, type SyncMap } from '@/lib/syncMap'

function makeMap(): SyncMap {
  return {
    version: 1,
    coverage: 0.9,
    audio: { durationMs: 100000, files: [] },
    sections: [
      { href: 'OEBPS/cover.xhtml', nsLength: 10, fragments: [] },
      {
        href: 'OEBPS/c1.xhtml',
        nsLength: 200,
        fragments: [
          [10, 60, 1000, 5000],
          [60, 100, 5000, 8000],
          // 100-140 is not timed
          [140, 200, 12000, 20000]
        ]
      },
      { href: 'OEBPS/c2.xhtml', nsLength: 100, fragments: [[0, 100, 20000, 30000]] },
      { href: 'OEBPS/c3.xhtml', nsLength: 100, fragments: [] }
    ]
  }
}

describe('syncMap', () => {
  describe('audioMsToPosition', () => {
    it('finds the sentence being spoken, inside a section', () => {
      const map = makeMap()
      expect(audioMsToPosition(map, 2500)).to.deep.equal({ href: 'OEBPS/c1.xhtml', nsOffset: 10, exact: true, distanceMs: 0 })
      expect(audioMsToPosition(map, 6000)).to.deep.equal({ href: 'OEBPS/c1.xhtml', nsOffset: 60, exact: true, distanceMs: 0 })
    })

    it('treats sentence boundaries as belonging to the sentence that starts there', () => {
      const map = makeMap()
      expect(audioMsToPosition(map, 5000)).to.include({ nsOffset: 60, exact: true })
      expect(audioMsToPosition(map, 1000)).to.include({ nsOffset: 10, exact: true })
      expect(audioMsToPosition(map, 20000)).to.include({ href: 'OEBPS/c2.xhtml', nsOffset: 0, exact: true })
    })

    it('crosses sections', () => {
      expect(audioMsToPosition(makeMap(), 25000)).to.deep.equal({ href: 'OEBPS/c2.xhtml', nsOffset: 0, exact: true, distanceMs: 0 })
    })

    it('uses the closer neighbour for a time in a gap', () => {
      const map = makeMap()
      // Gap 8000-12000: closer to the sentence that ended
      expect(audioMsToPosition(map, 9000)).to.deep.equal({ href: 'OEBPS/c1.xhtml', nsOffset: 60, exact: false, distanceMs: 1000 })
      // Closer to the sentence that starts
      expect(audioMsToPosition(map, 11500)).to.deep.equal({ href: 'OEBPS/c1.xhtml', nsOffset: 140, exact: false, distanceMs: 500 })
      // Exactly in the middle: the earlier sentence wins
      expect(audioMsToPosition(map, 10000)).to.include({ nsOffset: 60, exact: false })
    })

    it('uses the first sentence before it and the last after it', () => {
      const map = makeMap()
      expect(audioMsToPosition(map, 0)).to.deep.equal({ href: 'OEBPS/c1.xhtml', nsOffset: 10, exact: false, distanceMs: 1000 })
      expect(audioMsToPosition(map, 99000)).to.deep.equal({ href: 'OEBPS/c2.xhtml', nsOffset: 0, exact: false, distanceMs: 69000 })
    })

    it('returns null for a map with nothing timed or a time that is not a number', () => {
      const empty: SyncMap = { ...makeMap(), sections: [{ href: 'a', nsLength: 5, fragments: [] }] }
      expect(audioMsToPosition(empty, 1000)).to.equal(null)
      expect(audioMsToPosition(makeMap(), NaN)).to.equal(null)
    })
  })

  describe('positionToAudioMs', () => {
    it('gives the start of the sentence the position is in', () => {
      const map = makeMap()
      expect(positionToAudioMs(map, { href: 'OEBPS/c1.xhtml', nsOffset: 10 })).to.deep.equal({ ms: 1000, exact: true })
      expect(positionToAudioMs(map, { href: 'OEBPS/c1.xhtml', nsOffset: 59 })).to.deep.equal({ ms: 1000, exact: true })
      expect(positionToAudioMs(map, { href: 'OEBPS/c1.xhtml', nsOffset: 60 })).to.deep.equal({ ms: 5000, exact: true })
      expect(positionToAudioMs(map, { href: 'OEBPS/c1.xhtml', nsOffset: 199 })).to.deep.equal({ ms: 12000, exact: true })
    })

    it('uses the nearest timed sentence for a position that is not timed', () => {
      const map = makeMap()
      // Before the first timed sentence of the section
      expect(positionToAudioMs(map, { href: 'OEBPS/c1.xhtml', nsOffset: 3 })).to.deep.equal({ ms: 1000, exact: false })
      // Gap 100-140: nearer the end of the sentence before (offset 105), the start of the one after (offset 135)
      expect(positionToAudioMs(map, { href: 'OEBPS/c1.xhtml', nsOffset: 105 })).to.deep.equal({ ms: 8000, exact: false })
      expect(positionToAudioMs(map, { href: 'OEBPS/c1.xhtml', nsOffset: 135 })).to.deep.equal({ ms: 12000, exact: false })
      // Past the last sentence
      expect(positionToAudioMs(map, { href: 'OEBPS/c2.xhtml', nsOffset: 100 })).to.deep.equal({ ms: 30000, exact: false })
    })

    it('uses neighbouring sections for a section with no timed sentences', () => {
      const map = makeMap()
      // cover has nothing before it, so the first sentence after
      expect(positionToAudioMs(map, { href: 'OEBPS/cover.xhtml', nsOffset: 4 })).to.deep.equal({ ms: 1000, exact: false })
      // c3 has no timed sentences: the end of the last sentence before it
      expect(positionToAudioMs(map, { href: 'OEBPS/c3.xhtml', nsOffset: 50 })).to.deep.equal({ ms: 30000, exact: false })
    })

    it('returns null for a section that is not in the map or a map with nothing timed', () => {
      expect(positionToAudioMs(makeMap(), { href: 'OEBPS/other.xhtml', nsOffset: 0 })).to.equal(null)
      const empty: SyncMap = { ...makeMap(), sections: [{ href: 'a', nsLength: 5, fragments: [] }] }
      expect(positionToAudioMs(empty, { href: 'a', nsOffset: 0 })).to.equal(null)
    })
  })

  it('round-trips the start of every sentence', () => {
    const map = makeMap()
    for (const section of map.sections) {
      for (const [nsStart, , startMs] of section.fragments) {
        const ms = positionToAudioMs(map, { href: section.href, nsOffset: nsStart })
        expect(ms).to.deep.equal({ ms: startMs, exact: true })
        expect(audioMsToPosition(map, startMs)).to.include({ href: section.href, nsOffset: nsStart, exact: true })
      }
    }
  })

  it('hasTimedFragments', () => {
    expect(hasTimedFragments(makeMap())).to.equal(true)
    expect(hasTimedFragments({ ...makeMap(), sections: [] })).to.equal(false)
    expect(hasTimedFragments(null)).to.equal(false)
    expect(hasTimedFragments(undefined)).to.equal(false)
  })
})
