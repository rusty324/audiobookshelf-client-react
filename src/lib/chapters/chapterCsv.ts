/**
 * Fork: chapter lists as CSV, for the chapter editor's Import / Export.
 *
 * Export writes "#,Start,End,Title" with times as h:mm:ss.mmm, plus a byte
 * order mark so Excel reads accented titles as UTF-8.
 *
 * Import is forgiving, since the file may come from a spreadsheet or another
 * tool: comma, semicolon or tab separated; with or without a header row;
 * times as h:mm:ss(.ms), mm:ss(.ms) or seconds. Only the start times and
 * titles are used: each chapter ends where the next one starts, and the last
 * one at the end of the book, as Audiobookshelf chapters always do.
 *
 * Plain functions; the Vue client has a JavaScript copy (client/plugins/chapterCsv.js).
 */

const MAX_ROWS = 10000

/** "1:02:03.500" (hours not padded, milliseconds always shown) */
export function formatCsvTime(seconds: number): string {
  const totalMs = Math.max(0, Math.round(Number(seconds) * 1000))
  const ms = totalMs % 1000
  const totalSeconds = Math.floor(totalMs / 1000)
  const s = totalSeconds % 60
  const m = Math.floor(totalSeconds / 60) % 60
  const h = Math.floor(totalSeconds / 3600)
  return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(ms).padStart(3, '0')}`
}

/**
 * Seconds from "1:02:03", "1:02:03.5", "62:03", "62:03,5", "3723" or "3723.5"; null when unreadable
 *
 */
export function parseCsvTime(value: string | null | undefined): number | null {
  const text = String(value ?? '').trim()
  if (!text) return null
  if (/^\d+([.,]\d+)?$/.test(text)) return Number(text.replace(',', '.'))
  const match = /^(\d+):(\d{1,2})(?::(\d{1,2}))?(?:[.,](\d+))?$/.exec(text)
  if (!match) return null
  const [, a, b, c, fraction] = match
  // Two parts are minutes and seconds; three are hours, minutes and seconds
  const [h, m, s] = c === undefined ? [0, Number(a), Number(b)] : [Number(a), Number(b), Number(c)]
  if (s >= 60 || (c !== undefined && m >= 60)) return null
  return h * 3600 + m * 60 + s + (fraction ? Number(`0.${fraction}`) : 0)
}

const escapeCell = (value: string | number | null | undefined): string => {
  const text = String(value ?? '')
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

export interface CsvChapter {
  start: number
  end: number
  title: string
}

/**
 * @param chapters the chapters in order
 * @param duration the book's length, for the last chapter's end
 */
export function chaptersToCsv(chapters: { start: number; end?: number; title?: string }[], duration?: number): string {
  const rows: (string | number)[][] = [['#', 'Start', 'End', 'Title']]
  chapters.forEach((chapter, i) => {
    const next = chapters[i + 1]
    const end = next ? next.start : (chapter.end ?? duration ?? chapter.start)
    rows.push([i + 1, formatCsvTime(chapter.start), formatCsvTime(end), chapter.title || ''])
  })
  return '\uFEFF' + rows.map((row) => row.map(escapeCell).join(',')).join('\r\n') + '\r\n'
}

/** The delimiter used most outside quotes in the first line */
function detectDelimiter(text: string): string {
  const counts: Record<string, number> = { ',': 0, ';': 0, '\t': 0 }
  let inQuotes = false
  for (const char of text) {
    if (char === '"') inQuotes = !inQuotes
    else if (!inQuotes && (char === '\n' || char === '\r')) break
    else if (!inQuotes && char in counts) counts[char]++
  }
  const [delimiter, count] = Object.entries(counts).sort((a, b) => b[1] - a[1])[0]
  return count > 0 ? delimiter : ','
}

/**
 * Rows of cells, RFC 4180 style: quoted cells may hold delimiters, quotes ("") and line breaks
 *
 */
export function parseCsvRows(text: string): string[][] {
  const source = String(text || '').replace(/^\uFEFF/, '')
  const delimiter = detectDelimiter(source)
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let inQuotes = false
  for (let i = 0; i < source.length; i++) {
    const char = source[i]
    if (inQuotes) {
      if (char === '"' && source[i + 1] === '"') {
        cell += '"'
        i++
      } else if (char === '"') {
        inQuotes = false
      } else {
        cell += char
      }
    } else if (char === '"' && cell.trim() === '') {
      inQuotes = true
      cell = ''
    } else if (char === delimiter) {
      row.push(cell)
      cell = ''
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && source[i + 1] === '\n') i++
      row.push(cell)
      rows.push(row)
      row = []
      cell = ''
    } else {
      cell += char
    }
  }
  if (cell !== '' || row.length) {
    row.push(cell)
    rows.push(row)
  }
  return rows.map((r) => r.map((c) => c.trim())).filter((r) => r.some((c) => c !== ''))
}

const isWholeNumber = (value: string): boolean => /^\d+$/.test(String(value).trim())

/** Which column holds the start time and which the title, from a header row or from the data */
function findColumns(rows: string[][]): { header: boolean; start: number; title: number | undefined } | { error: string } {
  const first = rows[0]
  // A header has words and no times ("Start (h:mm:ss)" is a header, "0:12:31" is not)
  const looksLikeHeader = first.some((cell) => /[a-z]/i.test(cell)) && !first.some((cell) => parseCsvTime(cell) !== null && !isWholeNumber(cell))
  if (looksLikeHeader) {
    const name = (i: number) => first[i].toLowerCase()
    const columns = first.map((_, i) => i)
    const start = columns.find((i) => /start|begin|offset|^time$|timestamp/.test(name(i)))
    let title = columns.find((i) => /title|name/.test(name(i)))
    // A "Chapter" column is the title unless it only holds numbers (then it is the chapter number)
    if (title === undefined) title = columns.find((i) => /chapter/.test(name(i)) && rows.slice(1).some((r) => r[i] && !isWholeNumber(r[i])))
    if (start === undefined) return { error: 'No start time column found. Name it "Start" (or "Time").' }
    return { header: true, start, title }
  }
  // No header: the first column holding times is the start; the last column of text is the title.
  // A first column of plain numbers (1, 2, 3...) next to a column of times is the chapter number.
  const width = Math.max(...rows.map((r) => r.length))
  const columns = [...Array(width).keys()]
  const timeLike = (i: number) => rows.every((r) => !r[i] || parseCsvTime(r[i]) !== null)
  const numbering = (i: number) => rows.every((r) => isWholeNumber(r[i] || ''))
  const start = columns.find((i) => timeLike(i) && !(i === 0 && numbering(0) && width > 1 && timeLike(1)))
  if (start === undefined) return { error: 'No column of start times found' }
  const title = [...columns].reverse().find((i) => i !== start && !timeLike(i))
  return { header: false, start, title }
}

/**
 * Chapters from a CSV file's text
 *
 * @param options.duration the book's length, for the last chapter's end
 */
export function chaptersFromCsv(text: string, { duration }: { duration: number }): { chapters: CsvChapter[] } | { error: string } {
  const rows = parseCsvRows(text)
  if (!rows.length) return { error: 'The file is empty' }
  const columns = findColumns(rows)
  if ('error' in columns) return { error: columns.error }
  const dataRows = columns.header ? rows.slice(1) : rows
  if (!dataRows.length) return { error: 'The file has a header but no chapters' }
  if (dataRows.length > MAX_ROWS) return { error: `The file has more than ${MAX_ROWS} chapters` }

  const unreadable: number[] = []
  const parsed = dataRows.map((row, i) => {
    const start = parseCsvTime(row[columns.start])
    if (start === null) unreadable.push(i + (columns.header ? 2 : 1))
    return { start, title: columns.title === undefined ? '' : row[columns.title] || '' }
  })
  if (unreadable.length) {
    const list = unreadable.slice(0, 5).join(', ') + (unreadable.length > 5 ? ` and ${unreadable.length - 5} more` : '')
    return { error: `Unreadable start time on line ${list}. Use h:mm:ss, mm:ss or seconds.` }
  }

  const chapters = parsed.map((chapter, i) => ({
    start: chapter.start as number,
    end: i + 1 < parsed.length ? (parsed[i + 1].start as number) : duration,
    title: chapter.title
  }))
  return { chapters }
}

/** "Book Title - chapters.csv", without characters file systems refuse */
export function chaptersCsvFilename(title: string | null | undefined): string {
  const safe = String(title || 'Audiobook')
    .replace(/[\\/:*?"<>|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  return `${safe || 'Audiobook'} - chapters.csv`
}
