/**
 * Where a reader position is, counted the way the sync map counts it (see
 * src/lib/syncMap.ts): the number of non-whitespace characters before it in
 * its section's document.
 *
 * Counted in characters rather than UTF-16 units, and with the same notion of
 * whitespace as the Python tool that makes the maps (`str.isspace`), so that
 * both sides agree on text with astral characters or unusual spaces. Text
 * inside `script` and `style` is not counted, and neither side counts anything
 * outside `body`.
 */

/** Characters Python's `str.isspace()` is true for */
export function isSyncWhitespace(codePoint: number): boolean {
  return (
    (codePoint >= 0x09 && codePoint <= 0x0d) ||
    (codePoint >= 0x1c && codePoint <= 0x20) ||
    codePoint === 0x85 ||
    codePoint === 0xa0 ||
    codePoint === 0x1680 ||
    (codePoint >= 0x2000 && codePoint <= 0x200a) ||
    codePoint === 0x2028 ||
    codePoint === 0x2029 ||
    codePoint === 0x202f ||
    codePoint === 0x205f ||
    codePoint === 0x3000
  )
}

/** Number of non-whitespace characters in a string */
export function countNonWhitespace(text: string): number {
  let n = 0
  for (const ch of text) {
    if (!isSyncWhitespace(ch.codePointAt(0)!)) n++
  }
  return n
}

const SKIPPED_TAGS = new Set(['SCRIPT', 'STYLE'])

/** The text nodes that count, in document order */
function* countedTextNodes(doc: Document): Generator<Text> {
  const root = doc.body ?? doc.documentElement
  if (!root) return
  const walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      for (let el = node.parentElement; el && el !== root; el = el.parentElement) {
        if (SKIPPED_TAGS.has(el.tagName.toUpperCase())) return NodeFilter.FILTER_REJECT
      }
      return NodeFilter.FILTER_ACCEPT
    }
  })
  for (let n = walker.nextNode(); n; n = walker.nextNode()) yield n as Text
}

/** Non-whitespace characters in the whole document (a section's `nsLength`) */
export function documentNsLength(doc: Document): number {
  let total = 0
  for (const node of countedTextNodes(doc)) total += countNonWhitespace(node.data)
  return total
}

/**
 * Non-whitespace characters before a point in the document
 *
 * @param node a text node, or an element (then `offset` is a child index, as in a Range)
 */
export function pointToNsOffset(doc: Document, node: Node, offset: number): number {
  const point = doc.createRange()
  point.setStart(node, offset)
  point.collapse(true)
  let count = 0
  for (const text of countedTextNodes(doc)) {
    if (text === node) return count + countNonWhitespace(text.data.slice(0, offset))
    // -1: the start of this text node is before the point, and the point is not inside it
    if (point.comparePoint(text, 0) !== -1) break
    count += countNonWhitespace(text.data)
  }
  return count
}

/** Non-whitespace characters before the start of a range */
export function rangeToNsOffset(doc: Document, range: Range): number {
  return pointToNsOffset(doc, range.startContainer, range.startOffset)
}

/**
 * A collapsed range at the place with `nsOffset` non-whitespace characters
 * before it: just before the next non-whitespace character. An offset at or
 * past the end gives the end of the last counted text.
 */
export function nsOffsetToRange(doc: Document, nsOffset: number): Range | null {
  let remaining = Math.max(0, Math.floor(nsOffset))
  let last: Text | null = null
  for (const text of countedTextNodes(doc)) {
    last = text
    let unit = 0
    for (const ch of text.data) {
      if (!isSyncWhitespace(ch.codePointAt(0)!)) {
        if (remaining === 0) return collapsedAt(doc, text, unit)
        remaining--
      }
      unit += ch.length
    }
  }
  return last ? collapsedAt(doc, last, last.data.length) : null
}

function collapsedAt(doc: Document, text: Text, unit: number): Range {
  const range = doc.createRange()
  range.setStart(text, unit)
  range.collapse(true)
  return range
}
