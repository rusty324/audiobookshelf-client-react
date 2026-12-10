import { countNonWhitespace, documentNsLength, isSyncWhitespace, nsOffsetToRange, pointToNsOffset, rangeToNsOffset } from '@/lib/ereader/syncPosition'

function parse(body: string, head = ''): Document {
  return new DOMParser().parseFromString(`<!DOCTYPE html><html><head>${head}</head><body>${body}</body></html>`, 'text/html')
}

describe('syncPosition', () => {
  describe('whitespace', () => {
    it('matches what Python str.isspace counts as whitespace', () => {
      const whitespace = [
        0x09, 0x0a, 0x0b, 0x0c, 0x0d, 0x1c, 0x1d, 0x1e, 0x1f, 0x20, 0x85, 0xa0, 0x1680, 0x2000, 0x2005, 0x200a, 0x2028, 0x2029, 0x202f, 0x205f, 0x3000
      ]
      for (const code of whitespace) expect(isSyncWhitespace(code), code.toString(16)).to.equal(true)
      // JavaScript's \s counts U+FEFF; Python does not. Zero-width characters are not whitespace on either side.
      const notWhitespace = [0x08, 0x0e, 0x1b, 0x21, 0x41, 0xa1, 0x180e, 0x200b, 0x200c, 0x200d, 0x2060, 0xfeff, 0x3001]
      for (const code of notWhitespace) expect(isSyncWhitespace(code), code.toString(16)).to.equal(false)
    })

    it('counts characters, not UTF-16 units', () => {
      expect(countNonWhitespace('a b\n c')).to.equal(3)
      expect(countNonWhitespace('😀 😀')).to.equal(2)
      expect(countNonWhitespace(' 　')).to.equal(0)
    })
  })

  describe('documentNsLength', () => {
    it('counts the body text, across elements, ignoring whitespace-only differences', () => {
      const a = parse('<p>Hello, <em>wor</em>ld.</p>\n<p>Bye</p>')
      const b = parse('<p>Hello,\n   <em>wor</em> ld .</p><p>  Bye </p>')
      expect(documentNsLength(a)).to.equal(15)
      expect(documentNsLength(b)).to.equal(15)
    })

    it('skips script and style, and anything in the head', () => {
      const doc = parse('<p>ab</p><script>var x = 1</script><style>p { color: red }</style><div>cd<script>zz</script></div>', '<title>The title</title>')
      expect(documentNsLength(doc)).to.equal(4)
    })
  })

  describe('rangeToNsOffset and nsOffsetToRange', () => {
    const html = '<h1>Title</h1>\n<p>One two. <b>Three</b> four.</p>\n<p>Five.</p><script>skip me</script><p>Six</p>'

    it('finds the offset of a point inside a text node', () => {
      const doc = parse(html)
      const text = doc.querySelector('p')!.firstChild as Text // "One two. "
      const range = doc.createRange()
      range.setStart(text, 4) // before "two"
      expect(rangeToNsOffset(doc, range)).to.equal('Title'.length + 'One'.length)
    })

    it('finds the offset of an element point', () => {
      const doc = parse(html)
      const p = doc.querySelectorAll('p')[1]
      const before = doc.createRange()
      before.setStart(p, 0)
      expect(rangeToNsOffset(doc, before)).to.equal('TitleOnetwo.Threefour.'.length)
      // End of the body
      const end = doc.createRange()
      end.setStart(doc.body, doc.body.childNodes.length)
      expect(rangeToNsOffset(doc, end)).to.equal(documentNsLength(doc))
    })

    it('does not count text after the point, or script text', () => {
      const doc = parse(html)
      const six = doc.querySelectorAll('p')[2].firstChild as Text
      expect(pointToNsOffset(doc, six, 0)).to.equal('TitleOnetwo.Threefour.Five.'.length)
    })

    it('puts the range just before the next non-whitespace character', () => {
      const doc = parse(html)
      const range = nsOffsetToRange(doc, 'Title'.length)!
      expect(range.collapsed).to.equal(true)
      expect(range.startContainer.textContent).to.equal('One two. ')
      expect(range.startOffset).to.equal(0)
      const second = nsOffsetToRange(doc, 'TitleOne'.length)!
      expect(second.startContainer.textContent).to.equal('One two. ')
      expect(second.startOffset).to.equal(4)
    })

    it('round-trips every offset in the document', () => {
      const doc = parse(html)
      const total = documentNsLength(doc)
      for (let n = 0; n < total; n++) {
        const range = nsOffsetToRange(doc, n)!
        expect(rangeToNsOffset(doc, range), `offset ${n}`).to.equal(n)
      }
    })

    it('gives the end of the last text for an offset at or past the end, and null for no text', () => {
      const doc = parse(html)
      const total = documentNsLength(doc)
      const range = nsOffsetToRange(doc, total + 50)!
      expect(range.startContainer.textContent).to.equal('Six')
      expect(range.startOffset).to.equal(3)
      expect(rangeToNsOffset(doc, range)).to.equal(total)
      expect(nsOffsetToRange(parse('<p>  </p>'), 0)!.startContainer.nodeType).to.equal(Node.TEXT_NODE)
      expect(nsOffsetToRange(parse(''), 0)).to.equal(null)
    })

    it('handles astral characters and non-breaking spaces', () => {
      const doc = parse('<p>a😀 b😀c</p>')
      expect(documentNsLength(doc)).to.equal(5)
      for (let n = 0; n < 5; n++) {
        expect(rangeToNsOffset(doc, nsOffsetToRange(doc, n)!), `offset ${n}`).to.equal(n)
      }
      // Offset 3 is before the second emoji: UTF-16 index 5 (a, 2 for the emoji, nbsp, b)
      const range = nsOffsetToRange(doc, 3)!
      expect(range.startOffset).to.equal(5)
    })
  })
})
